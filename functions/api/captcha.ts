import { createCaptcha } from "../../server/captcha";
import { json, type Ctx } from "../../server/env";

export const onRequestGet = async ({ env }: Ctx) => {
  const c = await createCaptcha(env);
  // The reCAPTCHA response (the public site key) is the same for everyone, so let the edge cache it.
  return json(c, 200, { "Cache-Control": c.provider === "recaptcha" ? "public, max-age=300, s-maxage=86400" : "no-store" });
};
