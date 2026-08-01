"""Static legal content for pin1 — Privacy Policy and Terms of Service.

Served via /api/legal/privacy and /api/legal/terms as HTML. These are the
public URLs you submit to Apple App Store Connect and Google Play Console
during store listing setup.

Update the LAST_UPDATED constant whenever content changes. Both stores are
happy with self-hosted policies as long as they are:
  - Publicly reachable (no auth wall)
  - Cover data collection, use, retention, sharing, user rights
  - Have clear contact info
"""

LAST_UPDATED = "2025-06-30"
CONTACT_EMAIL = "pin1@crazylauncher.com"  # <-- change this if your support email is different

_BASE_CSS = """
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0; padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  background: #F8FAFC; color: #0F172A;
  line-height: 1.6;
}
.wrap { max-width: 760px; margin: 0 auto; padding: 32px 20px 60px; }
header { border-bottom: 1px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 24px; }
.brand { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.brandPin { width: 32px; height: 32px; border-radius: 16px; background: #16A34A; color: #FFF; font-weight: 900; display: inline-flex; align-items: center; justify-content: center; font-size: 16px; }
.brandName { font-size: 20px; font-weight: 900; letter-spacing: 1px; }
h1 { font-size: 28px; margin: 4px 0; letter-spacing: 0.3px; }
h2 { font-size: 18px; margin-top: 32px; margin-bottom: 8px; color: #0F172A; }
h3 { font-size: 15px; margin-top: 20px; margin-bottom: 4px; color: #334155; }
p, li { font-size: 15px; color: #334155; }
ul { padding-left: 22px; }
li { margin-bottom: 4px; }
.updated { color: #64748B; font-size: 13px; }
.card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 18px; margin: 14px 0; }
strong { color: #0F172A; }
a { color: #16A34A; }
footer { color: #94A3B8; font-size: 12px; margin-top: 40px; padding-top: 16px; border-top: 1px solid #E2E8F0; }
.tocBox { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 18px; margin-bottom: 24px; }
.tocBox h3 { margin-top: 0; }
"""

def _shell(title: str, body: str) -> str:
    return f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} · pin1</title>
<style>{_BASE_CSS}</style>
</head><body><div class="wrap">
<header>
  <div class="brand"><span class="brandPin">1</span><span class="brandName">pin1</span></div>
  <h1>{title}</h1>
  <p class="updated">Last updated: {LAST_UPDATED}</p>
</header>
{body}
<footer>
  <p>pin1 · a location-based visual request network.<br />
  Questions? Reach us at <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p>
</footer>
</div></body></html>"""


PRIVACY_POLICY_HTML = _shell("Privacy Policy", f"""
<div class="tocBox">
  <h3>Quick summary</h3>
  <p>We only collect what we need to run pin1: your account details, your location (when you use the map), any photos or videos you take with pin1, and payment info handled by our payment providers (Stripe / Razorpay). We do not sell your data. You can delete your account anytime from Profile → Delete Account.</p>
</div>

<h2>1. Who we are</h2>
<p>pin1 (the "app," "we," "us") is a location-based visual request network. This policy explains what personal data we collect, how we use it, and your rights over it. If you have any questions, email <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p>

<h2>2. What we collect and why</h2>

<h3>2.1 Account data</h3>
<ul>
  <li><strong>Username</strong> — your public identity in the app. Chosen by you at signup.</li>
  <li><strong>Password (hashed)</strong> — stored using bcrypt one-way hashing. We never see or store the plain-text password.</li>
  <li><strong>Email address</strong> (optional) — only if you sign in with Google.</li>
  <li><strong>Country code</strong> — used to determine pricing tier (T1 / T2 / T3) and payment provider.</li>
  <li><strong>Google account identifier</strong> (optional) — only if you use "Sign in with Google". We store your Google user ID and email to keep you signed in.</li>
</ul>

<h3>2.2 Location data</h3>
<ul>
  <li><strong>Approximate location</strong> — while you use the map, so we can show nearby requests, spot posts and community alerts.</li>
  <li><strong>Precise location (optional, opt-in)</strong> — if you enable "Background Bounty Alerts", we use iOS/Android native geofencing to notify you when you walk within 100m of an active bounty. This runs on-device — pin1's servers never receive your continuous location.</li>
  <li>You can toggle location off anytime in your OS settings. If you do, map features become read-only and geofencing stops.</li>
</ul>

<h3>2.3 Photos and videos</h3>
<ul>
  <li>Media you capture with pin1 to fulfil a request is uploaded to our servers so it can be delivered to the requester.</li>
  <li>If you choose to publish a delivery to the public Spot Feed, that photo/video becomes visible to other users near that location for 24 hours, after which it is automatically deleted from our servers.</li>
  <li>Every uploaded photo is scanned by an AI vision service (Anthropic Claude Vision) to detect and block sexual, violent or otherwise policy-violating content before it reaches other users. We do not retain the AI's analysis after the check.</li>
</ul>

<h3>2.4 Community alerts</h3>
<ul>
  <li>Free text pins you drop on the map (e.g. "traffic jam here", "sale at store X") are stored with the location you chose and expire automatically (6 hours, extended by upvotes up to 24h).</li>
</ul>

<h3>2.5 Payments</h3>
<ul>
  <li>Wallet top-ups are processed by <strong>Stripe</strong> (global users) or <strong>Razorpay</strong> (users in India). Card / UPI / bank details are handled entirely by them — pin1's servers never see or store your card number, CVV or UPI PIN.</li>
  <li>We do store your <strong>UPI ID</strong> if you choose to save it for wallet withdrawals in India.</li>
  <li>We keep records of your transactions (amounts, timestamps, references) for 7 years to comply with Indian and international tax and anti-money-laundering laws.</li>
</ul>

<h3>2.6 Usage and product analytics</h3>
<ul>
  <li>Counters we compute on the server: number of spots published, current daily streak, reactions given, badge tier. These are used to power in-app features (streaks, badges, leaderboards).</li>
  <li>We do not use third-party advertising trackers, and we do not build advertising profiles about you.</li>
</ul>

<h3>2.7 Reports and moderation</h3>
<ul>
  <li>If you report another user or a piece of content, we store the report (target, reason, optional details, your user ID) so our moderators can review it. Reports remain confidential — the reported user is not shown who reported them.</li>
</ul>

<h2>3. How we use your data</h2>
<ul>
  <li>To provide the core service — matching requesters and receivers, showing you nearby spots, delivering media.</li>
  <li>To keep pin1 safe — moderating uploaded content, detecting spam, enforcing our Community Guidelines.</li>
  <li>To process payments and payouts.</li>
  <li>To debug and improve the app.</li>
  <li>To send you app-internal notifications about requests, geofence hits and streak rewards (only after you opt in to notifications).</li>
</ul>
<p>We do <strong>not</strong> sell your data. We do <strong>not</strong> share your personal data with third parties for their own marketing.</p>

<h2>4. Who we share data with</h2>
<ul>
  <li><strong>Stripe, Inc.</strong> — payment processing for global users. See <a href="https://stripe.com/privacy">stripe.com/privacy</a>.</li>
  <li><strong>Razorpay Software Pvt Ltd.</strong> — payment processing for India. See <a href="https://razorpay.com/privacy/">razorpay.com/privacy</a>.</li>
  <li><strong>Google LLC</strong> — Sign in with Google (only if you use it) and Google Maps for map rendering.</li>
  <li><strong>Anthropic PBC</strong> — Claude Vision NSFW moderation of uploaded media.</li>
  <li><strong>OpenAI, LLC</strong> — Text moderation of request notes.</li>
  <li><strong>Emergent hosting</strong> — the infrastructure that runs pin1's servers and database.</li>
</ul>
<p>Each of these processors is contractually required to use your data only to provide the service they perform for pin1.</p>

<h2>5. Retention</h2>
<ul>
  <li>Account data: kept while your account is active.</li>
  <li>Spot posts (photos/videos): 24 hours from publication, then permanently deleted.</li>
  <li>Community alerts: 6–24 hours from posting, then permanently deleted.</li>
  <li>Transaction records: 7 years (tax/legal requirement).</li>
  <li>Deleted accounts: your PII is scrubbed immediately. Non-identifying references in historical content (spot posts, transactions) are replaced with an anonymized ID.</li>
</ul>

<h2>6. Your rights</h2>
<p>Depending on where you live, you have the right to:</p>
<ul>
  <li><strong>Delete your account</strong> and personal data — do this from Profile → Delete Account within the app.</li>
  <li><strong>Access</strong> a copy of the personal data we hold about you.</li>
  <li><strong>Correct</strong> inaccurate data.</li>
  <li><strong>Restrict</strong> or object to certain processing.</li>
  <li><strong>Withdraw consent</strong> to optional processing (location, notifications) via your device settings.</li>
</ul>
<p>To exercise any of these, email <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>. We aim to respond within 30 days.</p>

<h2>7. Children</h2>
<p>pin1 is not directed at children under 13. If we learn that we have collected data from a child under 13 without a verifiable parent's consent, we will delete it.</p>

<h2>8. Security</h2>
<p>Passwords are hashed with bcrypt. Traffic to and from pin1 is encrypted in transit (HTTPS). Media at rest is protected by our hosting provider's encryption. No system is perfectly secure — please choose a strong, unique password.</p>

<h2>9. International transfers</h2>
<p>pin1's servers and processors may be located in countries other than yours. When we transfer your data internationally, we rely on the standard contractual protections offered by our processors.</p>

<h2>10. Changes to this policy</h2>
<p>If we materially change how we handle your data, we will update this page and prompt you inside the app before the changes affect you.</p>

<h2>11. Contact</h2>
<p><a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></p>
""")


TERMS_HTML = _shell("Terms of Service", f"""
<div class="tocBox">
  <h3>The short version</h3>
  <p>Be kind. Don't post anything illegal, sexual, harassing or dangerous. Use pin1 only for lawful purposes. We can suspend or terminate accounts that break these rules. Everything you post to pin1 belongs to you — you just grant us permission to display it in the app.</p>
</div>

<h2>1. Acceptance</h2>
<p>By creating an account or using pin1, you agree to these Terms and to our Privacy Policy. If you don't agree, please don't use pin1.</p>

<h2>2. Eligibility</h2>
<ul>
  <li>You must be at least <strong>13 years old</strong> to use pin1 (16 in the EU, or the minimum digital-consent age of your country if higher).</li>
  <li>You must be legally able to enter a contract in your country.</li>
</ul>

<h2>3. Your account</h2>
<ul>
  <li>You are responsible for keeping your login credentials safe.</li>
  <li>You are responsible for everything that happens under your account, whether you did it or someone else did.</li>
  <li>Notify us immediately at <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a> if you believe someone has gained unauthorized access to your account.</li>
</ul>

<h2>4. What pin1 does</h2>
<p>pin1 lets you request or fulfil short photo / video / text moments anchored to real-world locations. Requesters escrow credits that are released to receivers upon successful delivery. Delivered media may optionally be published to a public 24-hour "Spot Feed".</p>

<h2>5. Content rules</h2>
<p>You will <strong>not</strong> upload, publish, request, or otherwise use pin1 to distribute content that:</p>
<ul>
  <li>Contains nudity, sexual acts, or child sexual abuse material.</li>
  <li>Is violent, threatening, harassing, hateful or bullying.</li>
  <li>Promotes self-harm or suicide.</li>
  <li>Depicts illegal activity or infringes anyone's rights (including IP or privacy).</li>
  <li>Is spam, fraud, phishing, malware, or otherwise deceptive.</li>
  <li>Impersonates any person or organisation.</li>
  <li>Would expose a private individual to identification without their consent.</li>
</ul>
<p>Uploaded media is auto-scanned by AI moderation before delivery. Violations can lead to warnings, content removal, account suspension or permanent ban. Reports of illegal content will be forwarded to law enforcement where required.</p>

<h2>6. Community alerts</h2>
<p>Community alerts are user-generated. pin1 does not verify them. Follow local news and official sources for anything safety-critical. Deliberately posting false or misleading alerts is a violation of these Terms.</p>

<h2>7. Payments and payouts</h2>
<ul>
  <li>Top-ups are processed by Stripe (global) or Razorpay (India). Their terms and fees apply.</li>
  <li>Wallet credits come in two buckets: <strong>Promo</strong> (in-app only, non-withdrawable, earned via streaks / bonuses) and <strong>Cash</strong> (funded via top-ups, may be withdrawn to your linked account subject to local law).</li>
  <li>All amounts shown in the app are inclusive of applicable platform fees where required.</li>
  <li>You are responsible for any taxes on earnings you receive through pin1.</li>
</ul>

<h2>8. Refunds</h2>
<p>Top-up transactions are non-refundable once completed, except where required by law or where a technical error has resulted in an incorrect debit. Contact <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a> within 7 days of the transaction.</p>

<h2>9. Ownership</h2>
<ul>
  <li>You own the content you post. By posting, you grant pin1 a worldwide, royalty-free, non-exclusive licence to host, display, adapt (for formatting) and distribute your content solely to operate the service.</li>
  <li>This licence ends when the content is removed by you or auto-expired by the 24-hour timer — except that we may retain copies as required by law or for anti-abuse purposes.</li>
</ul>

<h2>10. Reporting and enforcement</h2>
<ul>
  <li>You can report any user or piece of content directly inside the app. We review reports within <strong>24 hours</strong>.</li>
  <li>We may remove content, suspend, or permanently terminate accounts that violate these Terms or our Community Guidelines, with or without prior notice.</li>
  <li>You may also appeal a moderation decision by emailing <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</li>
</ul>

<h2>11. Termination</h2>
<ul>
  <li>You can delete your account anytime from Profile → Delete Account. Deletion is irreversible.</li>
  <li>We may terminate your account for repeated Terms violations, for suspected fraud, or if required by law.</li>
</ul>

<h2>12. Disclaimers</h2>
<p>pin1 is provided <strong>"as is"</strong> without warranties of any kind. We do not guarantee that requests will be fulfilled, that any specific number of users will be near you, or that the service will be uninterrupted or error-free. Community alerts and user-generated content reflect the views of the users who posted them, not pin1.</p>

<h2>13. Limitation of liability</h2>
<p>To the maximum extent permitted by law, pin1's total liability to you for any claim arising out of or relating to these Terms or your use of the service is limited to the greater of (a) the amount you have paid to pin1 in the 12 months preceding the claim, or (b) INR 500 / USD 10. We are not liable for indirect, incidental or consequential damages.</p>

<h2>14. Governing law and disputes</h2>
<p>These Terms are governed by the laws of India (or, if you reside outside India, the laws of your country). Any dispute will be resolved by the competent courts of the location where pin1 is headquartered, unless local consumer-protection law grants you different rights.</p>

<h2>15. Changes to these Terms</h2>
<p>We may update these Terms from time to time. Material changes will be announced in-app before they take effect. Continued use of pin1 after the change means you accept the updated Terms.</p>

<h2>16. Contact</h2>
<p><a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></p>
""")
