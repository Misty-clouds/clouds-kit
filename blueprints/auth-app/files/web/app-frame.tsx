"use client";
// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned and unbranded:
// restyle it with your design system. It is never upgraded.
//
// Every route except the public ones renders inside this frame, and only for a signed-in user,
// so screens added later (for example by `clouds-kit kit add`) are protected automatically.
// The API still checks every request: this frame is navigation, not security.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSession, useSignOut } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/auth/hooks";
import { navigation } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/navigation";

const PUBLIC_PATHS = ["/sign-in"];

export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const signOut = useSignOut();
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  useEffect(() => {
    if (!isPublic && session.data === null) router.replace("/sign-in");
    if (isPublic && session.data) router.replace("/");
  }, [isPublic, session.data, router]);

  if (isPublic) return <>{children}</>;
  if (session.isError) {
    return (
      <div className="center">
        <p role="alert">Could not reach the API: {session.error.message}</p>
        <button type="button" onClick={() => void session.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!session.data) {
    return (
      <div className="center" aria-busy="true">
        <span className="spinner" />
      </div>
    );
  }

  const user = session.data;
  return (
    <div className="frame">
      <aside className="sidebar">
        <Link href="/" className="brand">
          {{project.name}}
        </Link>
        <nav>
          {navigation.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="account">
          <span className="avatar" aria-hidden="true">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="who">
            <strong>{user.name}</strong>
            <span className="muted">{user.email}</span>
          </span>
          <button type="button" className="secondary" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </button>
        </div>
      </aside>
      <div className="content">{children}</div>
    </div>
  );
}
