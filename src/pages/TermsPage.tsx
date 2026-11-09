import { InfoLayout } from "../components/InfoLayout";
import { Link } from "../components/Link";
import { SITE } from "../lib/site";

export function TermsPage() {
  return (
    <InfoLayout
      title="Terms of Service"
      updated={SITE.legalUpdated}
      intro="By using Present Me you agree to these terms. They're short, so please read them."
    >
      <h2>The service</h2>
      <p>
        Present Me lets you upload presentation content and show it live to viewers who open your
        link or enter your code. It's provided free of charge, without accounts.
      </p>

      <h2>Your content</h2>
      <ul>
        <li>
          You keep ownership of everything you upload. You give us only the permission needed to
          store it, process it and show it to the people you share it with.
        </li>
        <li>
          You're responsible for your content and must have the right to share it, including any
          images, videos or third-party material in it.
        </li>
        <li>
          Anyone with your viewer link or code can see your presentation. Don't upload anything
          confidential.
        </li>
      </ul>

      <h2>Acceptable use</h2>
      <p>Don't use Present Me to:</p>
      <ul>
        <li>share anything illegal, or content that infringes someone else's rights;</li>
        <li>
          share harassing, hateful, sexually explicit or violent content, or content that exploits
          children;
        </li>
        <li>spread malware, phishing or spam, or try to deceive people;</li>
        <li>
          use interactive HTML or embedded websites to collect passwords, payment details or
          personal data from viewers;
        </li>
        <li>
          probe, overload or disrupt the service, or guess codes to access presentations that
          weren't shared with you.
        </li>
      </ul>
      <p>
        We may remove content or presentations that break these rules, without notice. To report
        something,{" "}
        <a href={SITE.contactUrl} target="_blank" rel="noopener">
          contact us
        </a>{" "}
        with the presentation code.
      </p>

      <h2>Your presenter link</h2>
      <p>
        The presenter link is the only way to control or delete a presentation. Keep it private.
        Anyone who has it can act as the presenter. We can't recover lost links.
      </p>

      <h2>Retention and availability</h2>
      <ul>
        <li>
          Presentations are deleted automatically after {SITE.retentionDays} days, or earlier if you
          choose. Keep your own copies of your files.
        </li>
        <li>
          Upload limits apply (for example 50 MB for PDF and PowerPoint, 20 MB for images, 5 MB for
          HTML, and a per-video limit).
        </li>
        <li>
          We may change, limit or stop the service at any time. We aim to keep it running but don't
          guarantee it will always be available or error-free.
        </li>
      </ul>

      <h2>No warranty</h2>
      <p>
        Present Me is provided "as is" and "as available", without warranties of any kind.
        PowerPoint slides are rendered in the browser and may not look exactly like they do in
        PowerPoint.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, we aren't liable for any indirect or consequential losses, or
        for loss of data, arising from your use of Present Me. Our total liability is limited to the
        amount you paid us, which is zero.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these terms. Continuing to use Present Me after a change means you accept the
        new terms. How we handle data is described in the{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </InfoLayout>
  );
}
