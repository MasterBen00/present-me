import { InfoLayout } from "../components/InfoLayout";
import { Link } from "../components/Link";
import { SITE } from "../lib/site";

export function PrivacyPage() {
  return (
    <InfoLayout
      title="Privacy Policy"
      updated={SITE.legalUpdated}
      intro="Present Me is built to collect as little as possible. There are no accounts, no tracking cookies and no analytics."
    >
      <h2>What we store</h2>
      <h3>Presentations you create</h3>
      <ul>
        <li>The title you give it and your setting for deleting it when it ends.</li>
        <li>
          The files you upload (PDF, PowerPoint, images, videos, HTML pages), the HTML code you
          paste, and the YouTube and website links you add, with their names, types and sizes.
        </li>
        <li>
          The live state of the presentation: the current slide, video position, and the pen and
          highlighter drawings on the current slide.
        </li>
      </ul>
      <p>
        This is stored on Cloudflare (R2 for files, Durable Objects for presentation data). It is
        not linked to your name, email or any account, because there are none.
      </p>

      <h3>In your browser</h3>
      <p>
        When you create a presentation, your browser keeps the presenter key for it in local
        storage, so you can return to the presenter screen. It never leaves your device except to
        prove you're the presenter. Present Me doesn't set cookies.
      </p>

      <h3>Technical data</h3>
      <p>
        Like any website, our hosting provider (Cloudflare) processes your IP address and request
        details to deliver the site, protect it from abuse and limit how often codes can be tried.
        Cloudflare may keep short-lived request logs for troubleshooting. We don't use this to
        identify or profile you.
      </p>

      <h2>Who can see a presentation</h2>
      <p>
        <strong>Anyone with the viewer link or the 6-character code can view a presentation</strong>{" "}
        while it exists. Codes are random, but they aren't passwords. Don't upload anything
        confidential or personal that you wouldn't show to the people you share it with.
      </p>
      <p>Only someone with the presenter link can change, end or delete a presentation.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          Everything in a presentation is deleted automatically {SITE.retentionDays} days after it
          was created.
        </li>
        <li>
          If you turn on <strong>Delete everything when it ends</strong>, it's deleted as soon as
          you end the presentation.
        </li>
        <li>You can delete it yourself at any time from the presenter screen.</li>
      </ul>
      <p>
        Deletion removes the files and presentation data. A deleted code is never reused for a new
        presentation.
      </p>

      <h2>Third parties</h2>
      <ul>
        <li>
          <strong>Cloudflare</strong> hosts the site and stores presentations. See{" "}
          <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener">
            Cloudflare's privacy policy
          </a>
          .
        </li>
        <li>
          <strong>YouTube</strong>: when a presentation includes a YouTube video, the player is
          loaded from YouTube, which may set cookies and collect data under{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">
            Google's privacy policy
          </a>
          .
        </li>
        <li>
          <strong>Embedded websites</strong>: when a presentation shows a website, that site is
          loaded directly from its owner and follows its own privacy policy.
        </li>
        <li>
          <strong>Interactive HTML</strong> uploaded or pasted by a presenter runs in a sandbox that
          can't read Present Me's data in your browser. It can still load content from the internet,
          so treat it like any web page from the person who shared it.
        </li>
      </ul>
      <p>We don't sell or share your data with anyone else, and we don't show ads.</p>

      <h2>Children</h2>
      <p>
        Present Me isn't directed at children under 13, and we don't knowingly collect their
        personal information.
      </p>

      <h2>Your choices</h2>
      <p>
        Because there are no accounts, the presenter link is how you control your data: use it to
        delete a presentation at any time. If you've lost it and need something removed, or if you
        see content that shouldn't be here,{" "}
        <a href={SITE.contactUrl} target="_blank" rel="noopener">
          contact us
        </a>{" "}
        with the presentation code.
      </p>

      <h2>Changes</h2>
      <p>
        We may update this policy. The date at the top shows when it last changed. See also the{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>
    </InfoLayout>
  );
}
