# Google Ads setup: CRM ke Qualified aur Won leads Google tak

Website par ad se aane wale lead ke saath Google ki click ID save hoti hai. Jab aap CRM mein us lead ko
**Qualified** ya **Won** karte hain, Google Ads roz ek CSV file (feed) se yeh jaankari utha leta hai. Isse Google
seekhta hai ki kaunse ad se *achhe* leads aate hain, sirf form bharne wale nahi.

Neeche ke menu naam 29 December 2026 ko Google ki help pages se liye gaye hain. Google inhe badalta rehta hai. Naam
thoda alag dikhe to us jagah ka milta-julta option chunein.

**Password kabhi chat, email ya WhatsApp par na bhejein.** Use server se seedha Data Manager mein paste karein.

| Kya | Kab karein |
|---|---|
| Step 1: Auto-tagging | Aaj hi. Iske bina click ID aati hi nahi |
| Step 2: Customer data terms | Aaj hi |
| Step 3 aur 4: Conversion actions aur feed | Jab admin ke **Google Ads** page par "Rows in the feed" kam se kam 1 ho |
| Step 5: Import check | Connect karne ke 1 se 3 din baad |
| Step 6: Primary banana | Kam se kam 4 hafte baad |

## Shuru karne se pehle

1. Website ka naya version live ho.
2. Feed ka username aur password server par set ho
   ([kaise karein](../hosting/node/README.md#google-ads-lead-feed)). Check: browser mein
   `https://jisgroup.in/feeds/google-ads-leads.csv` kholein. Username aur password maange to feed chalu hai.
3. Google Ads mein aapka access **Admin** ho. Roz ke import ke liye yeh zaroori hai.
4. Purane leads mein click ID nahi hai, isliye feed khaali se shuru hogi. Ad se naya lead aaye aur use Qualified
   karein, tab pehli row banegi. Khaali file par Google kya karta hai, yeh Google ne nahi likha hai, isliye pehli row
   ka wait karein.

## Step 1: Auto-tagging on karein

1. Google Ads mein **Admin** icon > **Account settings**.
2. **Auto-tagging** section kholein.
3. **Tag the URL that people click through from my ad** par tick karein.
4. **Save**.

Website ka check (Google Ads ke bina):

1. Incognito window mein `https://jisgroup.in/?gclid=TEST-123` kholein.
2. Kisi doosre page par jaakar form bharein. Yeh asli form hai, isliye email alert bhi aayega.
3. Admin > **Enquiries** mein us lead ka Source **Google Ads** dikhna chahiye.
4. Us lead ka status **Closed** kar dein, taaki woh kabhi Google ko na jaye.

## Step 2: Customer data terms aur enhanced conversions

April 2026 se "enhanced conversions" web aur leads dono ke liye ek hi setting hai.

1. **Goals** icon > **Settings**.
2. **Customer data use** panel kholein.
3. **Turn on enhanced conversions** par tick karein.
4. **Turn on conversion-based customer lists** ko khaali chhodein. Iski zaroorat nahi hai.
5. **Agree and save** > terms padhein > **Agree and continue**.

- Purani screen dikhe to: **Goals** > **Conversions** > **Settings** > "Customer data terms" ke paas **View Terms** >
  tick karein > **Agree** > **Save**.
- Terms dikhein hi nahi to conversion tracking kisi manager account (MCC) se chal rahi hai. Terms wahin accept karne honge.
- Google Tag Manager mein kuch badalna nahi hai.

## Step 3: "Qualified Lead - CRM" banayein aur feed jodein

Yeh poora step ek baar mein hota hai.

1. **Goals** icon > **Conversions** > **Summary** > **+ Create conversion action** (kahin **+ New conversion action**).
2. **Import** > **CRMs, files, or other data sources** > **Track conversions from clicks**.
3. Data source mein **Connect a new data source** > **HTTPS** search karke chunein > **Direct connection**.
4. Customer data policy padhkar tick karein > **Continue**.
5. Category **Qualified lead** chunein. Naam bilkul yahi likhein: `Qualified Lead - CRM`. Phir **Set up**.
6. Yeh teen cheezein bharein > **Next**:
   - URL: `https://jisgroup.in/feeds/google-ads-leads.csv`
   - Username: server wala `GOOGLE_ADS_FEED_USER`
   - Password: server wala `GOOGLE_ADS_FEED_PASSWORD`
7. **Filter lagana zaroori hai:** `conversion_name` barabar (equals) `Qualified Lead - CRM`. Filter ke bina Won wali
   rows bhi isi conversion mein gin jayengi.
8. Columns map karein:

   | Hamari file ka column | Google ka field |
   |---|---|
   | `gclid` | GCLID |
   | `gbraid` | GBRAID |
   | `wbraid` | WBRAID |
   | `email` | Email address |
   | `phone` | Phone number |
   | `conversion_time` | Conversion date and time |
   | `value` | Conversion value |
   | `currency` | Currency (agar field dikhe) |
   | `conversion_name` | Map nahi karna. Yeh sirf filter ke liye hai |

   - Email aur phone ko hash karne ki zaroorat nahi. Google khud karta hai.
   - Fallback time zone pooche to **India (GMT+05:30)** chunein.
9. **Next** > connection ka naam `JIS CRM - Qualified` > schedule mein **Daily** > **Finish** > **Save and continue**.
   Yeh naam baad mein na badlein, warna import ruk sakta hai.

Ab settings theek karein: **Goals** > **Conversions** > **Summary** > `Qualified Lead - CRM` > **Edit settings**:

- **Count: Every.** Google ki help kehti hai ki gbraid aur wbraid ke saath "Every" zaroori hai, warna upload error aa
  sakta hai. Leads do baar nahi ginenge, kyunki har lead ki ek hi row hai aur uska time kabhi nahi badalta.
- **Click-through conversion window: 90 days.**
- Value ka option dikhe to 1 INR.
- **Save** > **Done**.

Phir ise Secondary karein: **Summary** ke **Goals** tab mein **All your goals** > **Qualified lead** ke saamne
**Edit goal** > **Conversion action optimization** > `Qualified Lead - CRM` ko **Secondary (observe only)** > **Save**.

## Step 4: "Converted Lead - CRM" banayein

Step 3 dobara karein. Sirf yeh alag hoga:

- Category: **Converted lead**
- Naam: `Converted Lead - CRM`
- Filter: `conversion_name` barabar `Converted Lead - CRM`
- Connection ka naam: `JIS CRM - Converted`

Naya connection hi banayein, kyunki ek connection par ek hi filter lagta hai. Settings wahi: Every, 90 days, Secondary.

## Step 5: Import check karein

1. Google Ads mein **Tools** > **Data manager** > connection ke naam par click karein.
2. **Edit schedule** mein: Frequency **Daily**, Time Zone India, **Also run now** par tick > save. Import turant ek
   baar chalega.
3. Admin > **Google Ads** page par **Last fetched** ka time aur rows badalni chahiye. (Aap khud browser mein file
   kholenge to woh bhi gina jayega. Program ka naam saath mein dikhta hai.)
4. Data manager mein connection ke purane runs aur unke errors dekhein.
5. Report ke liye Campaigns table mein **All conv. (by conv. time)** column jodein. Secondary conversion sirf "All
   conversions" mein dikhti hai, "Conversions" mein nahi.
6. Agle din dekhein ki wahi lead dobara nahi gini gayi.

Kitna time lagta hai: click ke kam se kam 6 ghante baad hi import hota hai. Uske baad aam taur par 12 ghante, aur
gbraid/wbraid mein 72 ghante tak.

**Pehle import mein time zaroor check karein.** File mein time `2026-12-29 14:30:00+05:30` jaisa hai. Google ki list
mein bilkul yahi example nahi hai. Agar Google time par error de, to developer ko `lib/ads-feed.ts` mein `indiaTime`
dikhayein. Wahan ek line badalni hogi.

### Aam errors

| Google kya dikhata hai | Matlab | Kya karein |
|---|---|---|
| Invalid credentials | Username ya password galat | Server wali values dobara dalein. 20 galat koshish ke baad feed us address ko 15 minute rokti hai |
| Source not found | URL galat, ya feed band hai | URL check karein. Browser mein "not set up" dikhe to server par password set nahi hai |
| Firewall codes (4087, 4008, 21 …) | Server ne Google ko roka | Hosting firewall mein Google ke sabhi 27 IP ranges allow karein ([list](https://support.google.com/google-ads-data-manager/answer/14605515)) |
| Missing required column | Mapping galat | Step 3 ki table se milayein |
| Cannot find this conversion name | Naam match nahi, ya account alag hai | Naam bilkul same rakhein, spaces bhi |
| Click too old | Click 90 din se purana | Lambe deals mein normal hai. Chhod dein |
| Click too recent | Click ko 6 ghante nahi hue | Kuch nahi. Agle din apne aap ho jayega |
| Unknown clicks | Click is account ka nahi, ya test ID hai | Ek-do ho to chhod dein. Zyada ho to account check karein |
| Conversion precedes click | Time zone galat | Conversion date and time ki mapping aur time zone dekhein |
| Needs attention / Urgent | 25% / 75% se zyada rows fail, ya 48 ghante se import nahi hua | **View details** > **Review errors** |

## Step 6: "Qualified Lead - CRM" ko Primary kab banayein

Teeno baatein sahi hon, tab:

1. **4 hafte**, ya click se Qualified hone tak lagne wale time ka 3 guna, dono mein se jo zyada ho, nikal chuka ho.
2. Google Ads ke numbers CRM se lagbhag milte hon.
3. Har mahine theek-thaak Qualified leads aate hon. Google ne koi number nahi likha. Meri salah: ads se mahine ke
   lagbhag 30.

Kaise karein:

1. **Goals** > **Conversions** > **Summary** > **Goals** tab > **All your goals** > **Qualified lead** > **Edit goal**.
2. **Conversion action optimization** mein `Qualified Lead - CRM` ko **Primary** karein > **Save**.
3. Pehle ek hi campaign mein lagayein: **Campaigns** > **Settings** tab > campaign chunein > **Conversion goals** >
   **Campaign-specific** > **Qualified lead** chunein > **Save**.

Dhyan rakhein:

- Ek campaign mein "New Lead - JIS" aur "Qualified Lead - CRM" dono par bidding na karein. Ek hi lead do baar ginegi.
  Us campaign ke goals mein sirf Qualified lead rakhein.
- "New Lead - JIS" ko delete ya change na karein. Baaki campaigns usi par chalte rahenge.
- Badalne ke baad 1 se 2 conversion cycle tak bade changes na karein. "Learning" 7 din tak dikh sakta hai.
- "Converted Lead - CRM" ko Secondary hi rakhein, jab tak Won leads bahut kam hain.

## CRM mein roz ka kaam

- Status sahi aur jaldi lagayein. Google ko 90 din se purani click nahi chalti.
- Qualified ya Won lagane ke baad lead ko kam se kam **ek din** usi status par rehne dein, taaki Google use utha le.
  Uske baad Lost ya Closed kar sakte hain.
- Har status ka **pehla** time ek hi baar save hota hai. Galti se Won lag jaye to turant sahi status lagayein. Agar
  Google tab tak file utha chuka hai, to woh conversion Google Ads mein reh jayegi.
- Negotiation bhi Qualified gina jata hai. Lost, Closed, New aur Contacted kuch nahi bhejte.
- Call aur WhatsApp se aane wale leads CRM mein nahi hote, isliye feed mein bhi nahi aate.

## "Not Qualified - CRM" (zaroori nahi)

Yeh setting band hai. Chahiye to pehle Google Ads mein `Not Qualified - CRM` naam ka conversion action banayein (Step 3
ki tarah, apna connection aur filter), phir admin > **Google Ads** mein **Also send Not Qualified leads** par tick karein.
**Ise hamesha Secondary rakhein.** Primary kiya to Google aise hi kharab leads aur layega.

## Feed band karna ya password badalna

- Password badalna: server par `GOOGLE_ADS_FEED_PASSWORD` badlein, API restart karein, phir Data Manager mein naya
  password dalein. Google ki help mein iska alag option nahi likha. Na mile to connection dobara banayein.
- Feed band karna: server se password hata kar API restart karein. Leads aur click IDs safe rehte hain.

## Google ki help pages

- [Auto-tagging](https://support.google.com/google-ads/answer/3095550)
- [Enhanced conversions ki nayi setting](https://support.google.com/google-ads/answer/16884284)
- [HTTPS data source](https://support.google.com/google-ads-data-manager/answer/14605515) aur [file ka format](https://support.google.com/google-ads-data-manager/answer/14184381)
- [Conversion action banana](https://support.google.com/google-ads/answer/15707550)
- [gbraid / wbraid aur "Every"](https://support.google.com/google-ads/answer/15479791)
- [Count](https://support.google.com/google-ads/answer/3438531) aur [conversion window](https://support.google.com/google-ads/answer/3123169)
- [Connection manage karna](https://support.google.com/google-ads-data-manager/answer/13944739) aur [errors](https://support.google.com/google-ads-data-manager/answer/13944740)
- [Import ke errors](https://support.google.com/google-ads/answer/13321563)
- [Primary aur Secondary](https://support.google.com/google-ads/answer/11461796) aur [campaign goals](https://support.google.com/google-ads/answer/9143218)
- [Customer data policy](https://support.google.com/adspolicy/answer/7475709)
