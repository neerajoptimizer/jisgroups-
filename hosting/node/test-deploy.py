#!/usr/bin/env python3
"""Exercise the deployment transaction in a temporary sandbox, without sudo or a VPS."""
import hashlib
import io
import json
import os
import pathlib
import shlex
import subprocess
import tarfile
import tempfile
import unittest


SCRIPT = pathlib.Path(__file__).with_name("deploy.sh")
SHA = "a" * 40
RELEASE = f"{SHA}-123-1"


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="jis-deploy-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.site = self.root / "site"
        self.old = self.site / "releases" / "previous-release"
        self.old.mkdir(parents=True)
        (self.old / "old-content").write_text("retain me")
        (self.site / "current").symlink_to(self.old)
        self.env_file = self.root / "api.env"
        self.env_file.write_text("CAPTCHA_SECRET=not-read-by-deployer\n")
        self.routes = self.root / "jis-group-routes.conf"
        self.routes.write_text("old routes\n")
        # The VPS before its first website-server release: an API unit and no website unit.
        self.units = self.root / "units"
        self.units.mkdir()
        (self.units / "jis-group-api.service").write_text("old api unit\n")
        self.expected_units = {"jis-group-api.service": "old api unit\n"}
        self.cache = self.root / "cache"
        self.leads = self.root / "leads"
        self.leads.mkdir()
        (self.leads / "lead.json").write_text('{"name": "a lead"}\n')
        (self.leads / ".enquiry-1.tmp").write_text("half written")
        self.backups = self.root / "backups"
        self.mode = self.root / "mode"
        self.mode.write_text("success")
        # Restarts, by the release current at the time; every systemctl and nginx call, in order.
        self.log = self.root / "service.log"
        self.calls = self.root / "calls.log"
        self.fake_systemctl = self.make_command("systemctl", '''
import os, pathlib, signal, sys
site, mode_file, log, calls = map(pathlib.Path, sys.argv[1:5])
args = sys.argv[5:]
is_new = (site / "current").resolve().name != "previous-release"
mode = mode_file.read_text()
with calls.open("a") as f: f.write(" ".join(["systemctl", *args]) + "\\n")
if args[0] == "daemon-reload" and mode == "daemon-reload-fails" and calls.read_text().count("daemon-reload") == 1: sys.exit(1)
if args[0] == "restart":
    with log.open("a") as f: f.write(("new" if is_new else "previous") + "\\n")
    if is_new and mode == "restart-fails": sys.exit(1)
    if is_new and mode == "interrupt": os.kill(os.getppid(), signal.SIGTERM)
sys.exit(0)
''', self.site, self.mode, self.log, self.calls)
        self.fake_nginx = self.make_command("nginx", '''
import pathlib, sys
mode_file, routes, calls = map(pathlib.Path, sys.argv[1:4])
args = sys.argv[4:]
mode = mode_file.read_text()
with calls.open("a") as f: f.write(" ".join(["nginx", *args]) + "\\n")
if mode == "nginx-broken":
    print("nginx: [emerg] unexpected end of file", file=sys.stderr)
    sys.exit(1)
if args == ["-T"]:
    print("# configuration file /etc/nginx/nginx.conf:")
    if mode != "nginx-without-routes": print(f"# configuration file {routes}:")
if mode == "nginx-invalid" and routes.read_text() == "new routes\\n": sys.exit(1)
''', self.mode, self.routes, self.calls)
        self.fake_curl = self.make_command("curl", '''
import json, pathlib, sys
site, mode_file = map(pathlib.Path, sys.argv[1:3])
args = sys.argv[3:]
mode = mode_file.read_text()
is_new = (site / "current").resolve().name != "previous-release"
url = args[-1]
if is_new and mode == "health-fails": sys.exit(22)
if is_new and mode == "public-fails" and "jisgroup.in" in url: sys.exit(22)
if url.endswith("/deployment.json"):
    if mode == "wrong-version": print('{"sha":"wrong"}')
    else: print((site / "current/web/public/deployment.json").read_text())
elif url.endswith("/healthz"): print('{"ok":true}')
elif url.endswith("/api/captcha"): print('{"provider":"math"}')
elif url.endswith("/api/admin/me"):
    status, body = {
        "admin-not-configured": (503, {"error": "The admin dashboard is not set up on this server (ADMIN_USERS, ADMIN_SESSION_SECRET)."}),
        "admin-restricted": (403, {"error": "The admin dashboard cannot be used from this network."}),
        "admin-missing": (404, "<html>Not found</html>"),
        "admin-method": (405, {"error": "Method not allowed."}),
        "admin-html": (200, "<html>JIS</html>"),
        "admin-unrelated": (401, {"error": "Authentication required by another proxy"}),
    }.get(mode, (401, {"error": "Your session has ended. Please sign in again."}))
    if "--fail" in args and status >= 400: sys.exit(22)
    print(body if isinstance(body, str) else json.dumps(body))
    if "--write-out" in args: print(status, end="")
else: print("<html>JIS</html>")
''', self.site, self.mode)
        # Only the generated fixture script has alternate paths/commands or a relaxed UID check.
        # The production script has no environment overrides for privileged locations.
        source = SCRIPT.read_text()
        replacements = {
            "readonly SITE_ROOT=/var/www/jis-group": f"readonly SITE_ROOT={shlex.quote(str(self.site))}",
            "readonly ENV_FILE=/etc/jis-group.env": f"readonly ENV_FILE={shlex.quote(str(self.env_file))}",
            "readonly NGINX_ROUTES=/etc/nginx/snippets/jis-group-routes.conf": f"readonly NGINX_ROUTES={shlex.quote(str(self.routes))}",
            "readonly UNIT_DIR=/etc/systemd/system": f"readonly UNIT_DIR={shlex.quote(str(self.units))}",
            "readonly CACHE_DIR=/var/cache/jis-group": f"readonly CACHE_DIR={shlex.quote(str(self.cache))}",
            "readonly LEADS_DIR=/var/lib/jis-group/enquiries": f"readonly LEADS_DIR={shlex.quote(str(self.leads))}",
            "readonly BACKUP_DIR=/var/backups/jis-group": f"readonly BACKUP_DIR={shlex.quote(str(self.backups))}",
            "readonly SYSTEMCTL=/usr/bin/systemctl": f"readonly SYSTEMCTL={shlex.quote(str(self.fake_systemctl))}",
            "readonly NGINX=/usr/sbin/nginx": f"readonly NGINX={shlex.quote(str(self.fake_nginx))}",
            "readonly CURL=/usr/bin/curl": f"readonly CURL={shlex.quote(str(self.fake_curl))}",
            "readonly NODE=/usr/bin/node": "readonly NODE=/usr/bin/true",
            "readonly CHOWN=/usr/bin/chown": "readonly CHOWN=/usr/bin/true",
            "readonly SLEEP=/usr/bin/sleep": "readonly SLEEP=/usr/bin/true",
            "readonly JOURNALCTL=/usr/bin/journalctl": "readonly JOURNALCTL=/usr/bin/true",
            "readonly REQUIRE_ROOT=1": "readonly REQUIRE_ROOT=0",
        }
        for original, replacement in replacements.items():
            self.assertEqual(source.count(original), 1, original)
            source = source.replace(original, replacement)
        self.script = self.root / "deploy.sh"
        self.script.write_text(source)

    def make_command(self, name, python, *args):
        program = self.root / f"{name}.py"
        program.write_text(python)
        command = self.root / name
        command.write_text("#!/bin/sh\nexec /usr/bin/python3 " + " ".join(shlex.quote(str(arg)) for arg in [program, *args]) + ' "$@"\n')
        command.chmod(0o755)
        return command

    def artifact(self, extra=None, release_sha=SHA, routes=b"new routes\n"):
        archive = self.root / "artifact.tar.gz"
        files = {
            "web/server.js": b"console.log('website server');\n",
            "web/.next/BUILD_ID": b"build-id",
            "web/.next/server/app/page.js": b"// page\n",
            "web/public/deployment.json": json.dumps({"sha": SHA}).encode(),
            "web/public/images/logo.png": b"png",
            "web/content/settings.json": b"{}",
            "web/node_modules/next/package.json": b"{}",
            "build/node/hosting/node/server.js": b"console.log('compiled API');\n",
            "systemd/jis-group-web.service": b"web unit\n",
            "systemd/jis-group-api.service": b"api unit\n",
            "nginx-routes.conf": routes,
            "RELEASE_SHA": release_sha.encode(),
        }
        with tarfile.open(archive, "w:gz") as output:
            for name, data in files.items():
                member = tarfile.TarInfo(name)
                member.size = len(data)
                output.addfile(member, io.BytesIO(data))
            if extra is not None:
                output.addfile(extra, io.BytesIO(b"x") if extra.isfile() else None)
        return archive

    def deploy(self, archive=None, checksum=None):
        archive = archive or self.artifact()
        checksum = checksum or hashlib.sha256(archive.read_bytes()).hexdigest()
        result = subprocess.run(["bash", str(self.script), RELEASE, str(archive), checksum], capture_output=True, text=True, timeout=25)
        self.assertFalse(list(self.site.glob(".staging-*")), result.stderr)
        self.assertTrue((self.old / "old-content").is_file(), result.stderr)
        self.assertEqual((self.leads / "lead.json").read_text(), '{"name": "a lead"}\n')
        self.assertFalse(list(self.root.glob("backups/*.incoming")), "no half-made copy of the leads is left")
        return result

    def assert_prior_release(self):
        self.assertEqual((self.site / "current").resolve(), self.old)
        self.assertEqual(self.routes.read_text(), "old routes\n")
        self.assertFalse(list(self.routes.parent.glob("jis-group-routes.conf.incoming-*")))
        units = {path.name: path.read_text() for path in self.units.iterdir()}
        self.assertEqual(units, self.expected_units, "systemd units are back as they were")

    def call_log(self):
        return self.calls.read_text().splitlines() if self.calls.exists() else []

    def test_success_installs_exact_release_and_keeps_previous(self):
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        release = self.site / "releases" / RELEASE
        self.assertEqual((self.site / "current").resolve(), release)
        self.assertEqual((self.site / "current/RELEASE_SHA").read_text(), SHA)
        self.assertEqual(self.log.read_text().splitlines(), ["new"])
        self.assertIn("systemctl restart jis-group-web jis-group-api", self.call_log())
        # The release's units are installed, loaded and enabled before the services restart.
        self.assertEqual((self.units / "jis-group-web.service").read_text(), "web unit\n")
        self.assertEqual((self.units / "jis-group-api.service").read_text(), "api unit\n")
        self.assertEqual(sorted(path.name for path in self.units.iterdir()), ["jis-group-api.service", "jis-group-web.service"])
        calls = self.call_log()
        self.assertLess(calls.index("systemctl daemon-reload"), calls.index("systemctl restart jis-group-web jis-group-api"))
        self.assertIn("systemctl enable --quiet jis-group-web.service jis-group-api.service", calls)
        # The matching Nginx routes are installed and loaded once both servers answer.
        self.assertEqual(self.routes.read_text(), "new routes\n")
        calls = self.call_log()
        self.assertLess(calls.index("systemctl restart jis-group-web jis-group-api"), calls.index("nginx -t -q"))
        self.assertLess(calls.index("nginx -t -q"), calls.index("systemctl reload nginx"))
        # Optimised images are cached outside the release, so they survive the next deployment.
        cache = release / "web/.next/cache"
        self.assertTrue(cache.is_symlink())
        self.assertEqual(os.readlink(cache), str(self.cache))
        self.assertEqual((release / "web/public/images/logo.png").read_bytes(), b"png")

    def test_unchanged_routes_do_not_reload_nginx(self):
        self.routes.write_text("new routes\n")
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("systemctl reload nginx", self.call_log())
        self.assertNotIn("nginx -t -q", self.call_log())

    def test_unchanged_units_do_not_reload_systemd(self):
        (self.units / "jis-group-web.service").write_text("web unit\n")
        (self.units / "jis-group-api.service").write_text("api unit\n")
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("systemctl daemon-reload", self.call_log())
        self.assertIn("systemctl enable --quiet jis-group-web.service jis-group-api.service", self.call_log())

    def test_unit_failure_restores_units_before_any_switch(self):
        self.mode.write_text("daemon-reload-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("systemd units", result.stderr)
        self.assert_prior_release()
        self.assertFalse(self.log.exists(), "no service was restarted")
        self.assertFalse((self.site / "releases" / RELEASE).exists())
        self.assertEqual(self.call_log().count("systemctl daemon-reload"), 2, "units changed, then put back")

    def test_rollback_removes_a_newly_added_website_unit(self):
        self.mode.write_text("public-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        calls = self.call_log()
        self.assertLess(calls.index("systemctl stop jis-group-web"), calls.index("systemctl disable --quiet jis-group-web.service"))
        self.assertEqual(calls.count("systemctl daemon-reload"), 2)

    def test_rollback_restores_a_changed_website_unit(self):
        (self.units / "jis-group-web.service").write_text("operator's web unit\n")
        self.expected_units["jis-group-web.service"] = "operator's web unit\n"
        self.mode.write_text("public-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertNotIn("systemctl disable --quiet jis-group-web.service", self.call_log())

    def test_nginx_without_the_routes_file_changes_nothing(self):
        self.mode.write_text("nginx-without-routes")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Nginx does not load", result.stderr)
        self.assert_prior_release()
        self.assertEqual(self.call_log(), ["nginx -T"], "stopped before systemd or Nginx changed")

    def test_broken_nginx_configuration_changes_nothing(self):
        self.mode.write_text("nginx-broken")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("unexpected end of file", result.stderr, "Nginx's own error is shown")
        self.assert_prior_release()
        self.assertEqual(self.call_log(), ["nginx -T", "nginx -t -q"])

    def test_rejected_routes_restore_previous_routes_and_release(self):
        self.mode.write_text("nginx-invalid")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual(self.log.read_text().splitlines(), ["new", "previous"])

    def test_public_failure_restores_previous_routes(self):
        self.mode.write_text("public-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("--- Last attempt of public_ready ---", result.stderr, "the log shows why")
        self.assert_prior_release()
        self.assertEqual(self.call_log().count("systemctl reload nginx"), 2, "new routes loaded, then the previous ones")

    def test_rollback_to_static_release_stops_website_server(self):
        self.mode.write_text("public-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        calls = self.call_log()
        # Stopped, units put back, then only the API restarted on the static release.
        stop = calls.index("systemctl stop jis-group-web")
        restart = len(calls) - 1 - calls[::-1].index("systemctl restart jis-group-api")
        reload = len(calls) - 1 - calls[::-1].index("systemctl daemon-reload")
        self.assertLess(stop, reload)
        self.assertLess(reload, restart)
        self.assertNotIn("systemctl restart jis-group-web jis-group-api", calls[stop:])

    def test_rollback_to_server_release_restarts_both(self):
        (self.old / "web").mkdir()
        (self.old / "web/server.js").write_text("previous website server")
        self.mode.write_text("public-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual(self.call_log().count("systemctl restart jis-group-web jis-group-api"), 2)
        self.assertNotIn("systemctl stop jis-group-web", self.call_log())

    def test_old_releases_are_pruned(self):
        releases = self.site / "releases"
        old = [releases / f"{index:040x}-1-1" for index in range(1, 9)]
        for age, path in enumerate(old):
            path.mkdir()
            stamp = 1_700_000_000 + age * 60
            os.utime(path, (stamp, stamp))
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        kept = {path.name for path in releases.iterdir()}
        self.assertEqual(kept, {RELEASE, "previous-release", *(path.name for path in old[-5:])})

    def backup_files(self):
        return sorted(path.name for path in self.backups.iterdir()) if self.backups.is_dir() else []

    def test_leads_are_copied_before_any_change(self):
        for mode in ["success", "public-fails"]:
            with self.subTest(mode=mode):
                self.setUp()
                self.mode.write_text(mode)
                self.deploy()
                [name] = self.backup_files()
                self.assertRegex(name, r"^leads-\d{8}T\d{6}Z-a{12}\.tar\.gz$")
                self.assertEqual((self.backups / name).stat().st_mode & 0o777, 0o600)
                self.assertEqual(self.backups.stat().st_mode & 0o777, 0o700)
                with tarfile.open(self.backups / name) as copy:
                    self.assertEqual([member.name for member in copy.getmembers() if member.isfile()], ["./lead.json"])
                    self.assertEqual(copy.extractfile("./lead.json").read(), (self.leads / "lead.json").read_bytes())

    def test_leads_that_cannot_be_copied_stop_the_deployment(self):
        self.backups.write_text("a file where the backup folder should be")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("The leads could not be backed up", result.stderr)
        self.assert_prior_release()
        self.assertEqual(self.call_log(), ["nginx -T"], "stopped before systemd or Nginx changed")

    def test_server_without_leads_deploys(self):
        (self.leads / "lead.json").rename(self.root / "lead.json")
        (self.leads / ".enquiry-1.tmp").unlink()
        self.leads.rmdir()
        archive = self.artifact()
        checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
        result = subprocess.run(["bash", str(self.script), RELEASE, str(archive), checksum], capture_output=True, text=True, timeout=25)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.backup_files(), [])

    def test_old_copies_of_the_leads_are_pruned(self):
        self.backups.mkdir()
        old = [f"leads-202601{day:02d}T000000Z-{'b' * 12}.tar.gz" for day in range(1, 13)]
        for name in [*old, "content-2026-01-01.db"]:
            (self.backups / name).write_text("kept by hand or by an earlier deployment")
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        files = self.backup_files()
        self.assertEqual(files[0], "content-2026-01-01.db", "other backups are not touched")
        self.assertEqual(files[1:10], old[-9:])
        self.assertEqual(len(files), 11, "ten copies of the leads, the new one included")

    def test_checksum_failure_does_not_switch_or_restart(self):
        result = self.deploy(checksum="0" * 64)
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertFalse(self.log.exists())

    def test_bad_commit_does_not_switch(self):
        result = self.deploy(self.artifact(release_sha="b" * 40))
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()

    def test_traversal_and_secret_files_are_rejected(self):
        for name in ["web/../../escaped", "/escaped", "web/.env", "web/public/.htaccess", "web/.next/cache/images/x", "web/.next/.secret", "build/.env", "server/secrets", "out/index.html", "web/server.js", "systemd/other.service", "systemd/jis-group-web.service"]:
            with self.subTest(name=name):
                member = tarfile.TarInfo(name)
                member.size = 1
                result = self.deploy(self.artifact(extra=member))
                self.assertNotEqual(result.returncode, 0)
                self.assert_prior_release()
                self.assertFalse((self.root / "escaped").exists())

    def test_archive_links_are_rejected(self):
        for kind in [tarfile.SYMTYPE, tarfile.LNKTYPE]:
            with self.subTest(kind=kind):
                member = tarfile.TarInfo("web/link")
                member.type = kind
                member.linkname = "/etc/passwd"
                result = self.deploy(self.artifact(extra=member))
                self.assertNotEqual(result.returncode, 0)
                self.assert_prior_release()

    def test_restart_failure_restores_symlink_and_restarts_previous(self):
        self.mode.write_text("restart-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual(self.log.read_text().splitlines(), ["new", "previous"])

    def test_health_failure_rolls_back(self):
        self.mode.write_text("health-fails")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("--- Last attempt of servers_ready ---", result.stderr, "the log shows why")
        self.assert_prior_release()
        self.assertEqual(self.log.read_text().splitlines(), ["new", "previous"])

    def test_admin_not_configured_is_still_reachable(self):
        self.mode.write_text("admin-not-configured")
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.site / "current").resolve(), self.site / "releases" / RELEASE)

    def test_admin_ip_restriction_is_still_reachable(self):
        self.mode.write_text("admin-restricted")
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.site / "current").resolve(), self.site / "releases" / RELEASE)

    def assert_admin_failure_rolls_back(self, mode):
        self.mode.write_text(mode)
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual(self.log.read_text().splitlines(), ["new", "previous"])

    def test_missing_admin_route_rolls_back(self):
        self.assert_admin_failure_rolls_back("admin-missing")

    def test_admin_method_failure_rolls_back(self):
        self.assert_admin_failure_rolls_back("admin-method")

    def test_admin_html_response_rolls_back(self):
        self.assert_admin_failure_rolls_back("admin-html")

    def test_unrelated_admin_error_rolls_back(self):
        self.assert_admin_failure_rolls_back("admin-unrelated")

    def test_wrong_served_version_rolls_back(self):
        self.mode.write_text("wrong-version")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()

    def test_interrupt_after_switch_rolls_back(self):
        self.mode.write_text("interrupt")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual(self.log.read_text().splitlines(), ["new", "previous"])

    def test_existing_release_is_never_overwritten(self):
        existing = self.site / "releases" / RELEASE
        existing.mkdir()
        (existing / "keep").write_text("original")
        result = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_prior_release()
        self.assertEqual((existing / "keep").read_text(), "original")


if __name__ == "__main__":
    unittest.main(verbosity=2)
