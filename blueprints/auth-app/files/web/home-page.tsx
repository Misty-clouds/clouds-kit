"use client";
// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned: it replaced the
// starter's home page. Make it yours. It is never upgraded.
import { useSession } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/auth/hooks";

export default function Home() {
  const { data: user } = useSession();
  if (!user) return null;
  return (
    <main>
      <header className="page-header">
        <div>
          <h1>Welcome, {user.name.split(" ")[0]}</h1>
          <p className="muted">You are signed in to {{project.name}}.</p>
        </div>
      </header>
      <div className="grid">
        <section className="card">
          <h2>Your account</h2>
          <dl>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>Member since</dt>
            <dd>{new Date(user.createdAt).toLocaleDateString()}</dd>
          </dl>
        </section>
        <section className="card">
          <h2>Add a feature</h2>
          <p className="muted">Capabilities install into each app with one command, already wired to your auth.</p>
          <pre>
            <code>{`clouds-kit kit add documents --target api
clouds-kit kit add documents --target web --set page=example`}</code>
          </pre>
          <p className="muted">
            Then add <code>/documents</code> to <code>lib/navigation.ts</code>.
          </p>
        </section>
      </div>
    </main>
  );
}
