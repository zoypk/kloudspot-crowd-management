import { lazy, Suspense, useCallback, useState } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import type { Session } from "./api";
import { Login } from "./Login";
import { defaultWorkspaceRoute, parseWorkspaceHash, workspaceHash } from "./workspaceRoute";

const Workspace = lazy(() => import("./Workspace"));

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const signOut = useCallback((message?: string) => {
    if (!message) history.replaceState(null, '', '#/login');
    setNotice(message ?? '');
    setSession(null);
  }, []);
  if (!session) return <Login notice={notice} onLogin={value => {
    if (!parseWorkspaceHash(location.hash)) {
      history.replaceState(null, '', workspaceHash(defaultWorkspaceRoute));
    }
    setNotice('');
    setSession(value);
  }} />;
  return <Suspense fallback={<main className="loading-state loading-workspace" role="status"><Spinner /> Loading workspace…</main>}>
    <Workspace session={session} onSignOut={signOut} />
  </Suspense>;
}
