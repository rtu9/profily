import Link from "next/link";
import { branding } from "@/lib/branding";

export default function Home() {
  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section className="hero min-h-[70vh] bg-base-200 py-16">
        <div className="hero-content text-center">
          <div className="max-w-3xl">
            <div className="badge badge-primary badge-outline mb-4 text-xs md:text-sm font-medium">
              Personalized 1-to-1 Outreach Automation
            </div>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-base-content">
              Authentic outreach, sent directly from your Gmail
            </h1>
            <p className="py-6 text-base md:text-lg opacity-80 leading-relaxed max-w-2xl mx-auto">
              Connect your Gmail, provide your custom instructions and context, and let automation
              research relevant contacts and prepare individualized messages. Review drafts, enable
              automation with transparent daily limits, and inspect all sent activity directly in
              your Gmail Sent mailbox.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/onboarding" className="btn btn-primary btn-md md:btn-lg">
                Connect Gmail
              </Link>
              <a href="#how-it-works" className="btn btn-outline btn-md md:btn-lg">
                How it works
              </a>
            </div>
            <div className="mt-8 text-xs md:text-sm opacity-60">
              Free launch tier: 2 research sessions and 3 automated sends per user per day.
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="max-w-6xl mx-auto px-4 py-16 w-full scroll-mt-16">
        <div className="text-center mb-12">
          <div className="badge badge-secondary badge-outline mb-2">Workflow</div>
          <h2 className="text-3xl md:text-4xl font-bold text-base-content">
            How {branding.name} works
          </h2>
          <p className="mt-2 text-base opacity-75 max-w-xl mx-auto">
            A transparent five-step workflow designed for relevance, security, and human control.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-primary badge-sm">Step 1</span>
              <h3 className="card-title text-xl mt-2">Connect Gmail</h3>
              <p className="text-sm opacity-80">
                Sign in with Google and grant the minimal send-only permission (
                <code className="text-xs">gmail.send</code>). We never read your inbox or Sent
                message bodies. All tokens are encrypted server-side.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-primary badge-sm">Step 2</span>
              <h3 className="card-title text-xl mt-2">Context & Instructions</h3>
              <p className="text-sm opacity-80">
                Define your objective, background, and audience guidelines in Markdown. Use flexible
                placeholders like <code className="text-xs">{"{{USER_CONTEXT}}"}</code> and{" "}
                <code className="text-xs">{"{{OBJECTIVE}}"}</code>.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-primary badge-sm">Step 3</span>
              <h3 className="card-title text-xl mt-2">Live Preview</h3>
              <p className="text-sm opacity-80">
                Inspect realistic sample messages generated from your task instructions and public
                source research. Verify tone, facts, and relevance before any outreach begins.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-primary badge-sm">Step 4</span>
              <h3 className="card-title text-xl mt-2">Explicit Enablement</h3>
              <p className="text-sm opacity-80">
                Automation never runs without your explicit approval. Review daily session and send
                quotas, then turn automation on with one clear toggle.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-primary badge-sm">Step 5</span>
              <h3 className="card-title text-xl mt-2">Activity & Sent Inspection</h3>
              <p className="text-sm opacity-80">
                Follow staged research and dispatch outcomes in your activity ledger. Every message
                sent is immediately visible and verifiable in your personal Gmail Sent folder.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <span className="badge badge-secondary badge-sm">Control</span>
              <h3 className="card-title text-xl mt-2">Instant Pause & Disconnect</h3>
              <p className="text-sm opacity-80">
                Pause outreach at any time or disconnect your Gmail account instantly. Automatic
                suppression and deduplication prevent duplicate contacts.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Use Cases Section */}
      <section id="use-cases" className="bg-base-200 py-16 scroll-mt-16">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-12">
            <div className="badge badge-accent badge-outline mb-2">Use Cases</div>
            <h2 className="text-3xl md:text-4xl font-bold text-base-content">
              Authentic outreach for any goal
            </h2>
            <p className="mt-2 text-base opacity-75 max-w-xl mx-auto">
              Tailored for genuine one-to-one professional conversations, not bulk email blasting.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <div className="card bg-base-100 border border-base-300">
              <div className="card-body">
                <h3 className="card-title text-lg">Founders & Leadership</h3>
                <p className="text-sm opacity-80">
                  Connect with advisors, strategic partners, and peer founders. Every message is
                  individualized based on public company signals and shared interests.
                </p>
              </div>
            </div>

            <div className="card bg-base-100 border border-base-300">
              <div className="card-body">
                <h3 className="card-title text-lg">Partnerships & Collaborations</h3>
                <p className="text-sm opacity-80">
                  Initiate focused discussions with prospective collaborators. Reference verified
                  sources and public milestones rather than generic sales pitches.
                </p>
              </div>
            </div>

            <div className="card bg-base-100 border border-base-300">
              <div className="card-body">
                <h3 className="card-title text-lg">Career & Direct Inquiries</h3>
                <p className="text-sm opacity-80">
                  Reach out directly to engineering and product leaders. Bypass noisy applicant
                  portals with meaningful, context-rich inquiries sent from your Gmail.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Safety & Invariants Section */}
      <section className="max-w-6xl mx-auto px-4 py-16 w-full">
        <div className="text-center mb-12">
          <div className="badge badge-info badge-outline mb-2">Safety & Policy</div>
          <h2 className="text-3xl md:text-4xl font-bold text-base-content">
            Built for safety, privacy, and deliverability
          </h2>
          <p className="mt-2 text-base opacity-75 max-w-xl mx-auto">
            Strict technical boundaries protect your email reputation and your recipients.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <h3 className="card-title text-lg">Zero Bulk Blasting</h3>
              <p className="text-sm opacity-80">
                No mass BCC campaigns, scraped mailing lists, or sender rotation tricks. Every
                message is individually researched and synthesized for one recipient.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <h3 className="card-title text-lg">Send-Only Authority</h3>
              <p className="text-sm opacity-80">
                We only request permission to send messages. We do not read incoming emails, scan
                your inbox, or inspect your mailbox contents.
              </p>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <h3 className="card-title text-lg">Transparent Accounting</h3>
              <p className="text-sm opacity-80">
                Gmail API acceptance is reported honestly. We never falsely claim inbox delivery
                when only dispatch acceptance is known.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-12 text-center">
          <Link href="/onboarding" className="btn btn-primary btn-wide">
            Get started
          </Link>
        </div>
      </section>
    </div>
  );
}
