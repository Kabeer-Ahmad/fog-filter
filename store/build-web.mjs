/**
 * Makes the privacy and support pages the stores ask for.
 * Run: node store/build-web.mjs "Publisher name" support@example.com
 */
import fs from 'node:fs';

const [publisher, email] = process.argv.slice(2);
if (!publisher || !/^\S+@\S+\.\S+$/.test(email ?? '')) {
  console.error('Usage: node store/build-web.mjs "Publisher name" support@your-domain');
  process.exit(1);
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const contact = `<a href="mailto:${esc(email)}">${esc(email)}</a>`;
const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

const page = (title, body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 17px/1.6 system-ui, sans-serif; max-width: 42rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  h1 { font-size: 1.9rem; line-height: 1.2; }
  h2 { font-size: 1.2rem; margin-top: 2rem; }
</style>
${body}
</html>
`;

const privacy = page('Fog Filter privacy policy', `<h1>Fog Filter privacy policy</h1>
<p>Effective ${date}. Fog Filter is published by ${esc(publisher)}.</p>
<h2>Camera</h2>
<p>The app uses the back camera only while the driving view is open. Each picture is processed on your phone, shown on screen and discarded. Pictures and video are not saved, uploaded or shared. The app does not use the microphone.</p>
<h2>Data we collect</h2>
<p>None. There is no account, advertising, analytics or tracking. The app does not read your location or contacts, and no data is sent to us or to anyone else.</p>
<h2>Data kept on your phone</h2>
<p>Your filter and lane line settings are stored on your phone. Deleting the app deletes them.</p>
<h2>Permissions</h2>
<p>You can turn off camera access at any time in your phone settings. The demo works without it.</p>
<h2>App stores</h2>
<p>Apple or Google may collect information when you download the app, such as crash reports you have agreed to share. Their own privacy policies cover that.</p>
<h2>Children</h2>
<p>The app is made for drivers. It collects no data from anyone, including children.</p>
<h2>Changes</h2>
<p>If this policy changes, the new version and its date will appear on this page.</p>
<h2>Contact</h2>
<p>${contact}</p>`);

const support = page('Fog Filter support', `<h1>Fog Filter support</h1>
<p>Questions or problems: ${contact}</p>
<h2>How should I mount the phone?</h2>
<p>Sideways in a firm mount, low on the dashboard, with the back camera facing the road and nothing in front of the lens. Set it up before you move.</p>
<h2>The picture is not much clearer</h2>
<p>The app can only strengthen what the camera picks up. In very thick fog or in the dark there may be little to recover. Clean the windshield and the camera lens, and check that the filter is on High.</p>
<h2>No lane lines or obstacles are marked</h2>
<p>They are marked only when they can be made out. Worn paint, rain, glare and thick fog can hide them. Nothing marked does not mean the road is clear.</p>
<h2>I see a red screen</h2>
<p>The camera picture has stopped updating. Look at the road. When it is safe, close the driving view and open it again.</p>
<h2>The camera does not start</h2>
<p>Allow camera access for Fog Filter in your phone settings.</p>
<h2>Safety</h2>
<p>Fog Filter is a driving aid, not a safety system. Always look at the road and follow local law.</p>`);

fs.writeFileSync(new URL('web/privacy.html', import.meta.url), privacy);
fs.writeFileSync(new URL('web/support.html', import.meta.url), support);
console.log('Wrote store/web/privacy.html and store/web/support.html');
