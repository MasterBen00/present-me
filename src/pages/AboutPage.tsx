import { InfoLayout } from "../components/InfoLayout";
import { Link } from "../components/Link";
import { SITE } from "../lib/site";

export function AboutPage() {
  return (
    <InfoLayout
      title="About Present Me"
      intro="Present slides live and let everyone follow along on their own screen. No accounts, no installs."
    >
      <h2>How it works</h2>
      <ul>
        <li>
          <strong>Create a presentation</strong> and add PDF, PowerPoint (.pptx), images, videos,
          YouTube links, websites, or interactive HTML that everyone can click and play with.
        </li>
        <li>
          <strong>Share the 6-character code</strong>, the viewer link or the QR code with your
          audience. They join from any browser, on a laptop, phone or TV.
        </li>
        <li>
          <strong>Present.</strong> Viewers follow every slide change, video play and pause, the
          laser pointer, and anything you draw with the pen or highlighter, in real time.
        </li>
      </ul>

      <h2>No accounts</h2>
      <p>
        When you create a presentation you get a private <strong>presenter link</strong>. It is the
        only key to control and delete that presentation, so keep it safe. There's no password and
        no account to recover it.
      </p>

      <h2>Your content doesn't stick around</h2>
      <p>
        Presentations and their files are deleted automatically after {SITE.retentionDays} days. You
        can also choose to delete everything the moment the presentation ends, or delete it yourself
        at any time. Read the <Link href="/privacy">privacy policy</Link> for details.
      </p>

      <h2>Built on Cloudflare</h2>
      <p>
        Present Me runs on Cloudflare Workers, Durable Objects for live sync and R2 for file
        storage. PDFs and PowerPoint files are rendered in your browser, so they aren't converted on
        a server.
      </p>

      <h2>Who made this</h2>
      <p>
        Present Me is made by{" "}
        <a href={SITE.ownerUrl} target="_blank" rel="noopener">
          {SITE.owner}
        </a>
        . Questions, ideas or problems?{" "}
        <a href={SITE.contactUrl} target="_blank" rel="noopener">
          Get in touch
        </a>
        .
      </p>
    </InfoLayout>
  );
}
