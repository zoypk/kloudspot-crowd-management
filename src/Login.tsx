// Adapted from the Astryx Split Login template (MIT).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { Activity, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { login, ApiError, demoSession, type Session } from './apiClient';
import { LoginThemeSelector } from './theme';

export function Brand() {
  return <div className="brand">
    <span className="brand-mark"><Activity size={22} aria-hidden="true" /></span>
    <span>Crowd Management</span>
  </div>;
}

export function Login({ onLogin, notice }: { onLogin: (session: Session) => void; notice: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || !email.trim() || !password) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      onLogin(await login(email.trim(), password, controller.signal));
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof ApiError && failure.status === 401
        ? 'The login ID or password is incorrect.'
        : 'Sign-in is temporarily unavailable. Please try again.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  return <main className="login">
    <Card className="login-card" padding={0} width="100%">
      <Grid columns={{ minWidth: 290, repeat: 'fit' }} gap={0} className="login-grid">
        <div className="login-form">
          <div className="login-brand">
            <Brand />
            <LoginThemeSelector />
          </div>
          <form onSubmit={submit}>
            <VStack gap={5}>
              <div>
                <h1>Welcome to Crowd Management</h1>
                <p>Sign in to view occupancy and visitor activity across your venues.</p>
              </div>
              {notice && <p className="session-notice" role="status">{notice}</p>}
              <TextInput label="Email or login ID" htmlName="username" placeholder="name@company.com"
                autoComplete="username" autoCapitalize="none" hasSpellCheck={false} isRequired size="lg"
                value={email} onChange={value => { setEmail(value); setError(''); }} />
              <div className="password-field">
                <TextInput label="Password" htmlName="password" placeholder="Enter your password"
                  autoComplete="current-password" type={reveal ? 'text' : 'password'} isRequired size="lg"
                  controlClassName="password-control" value={password}
                  onChange={value => { setPassword(value); setError(''); }} />
                <Button className="password-toggle" variant="ghost" size="sm" type="button"
                  isIconOnly label={reveal ? 'Hide password' : 'Show password'}
                  icon={reveal ? <EyeOff size={17} /> : <Eye size={17} />}
                  onClick={() => setReveal(value => !value)} />
              </div>
              {error && <p className="inline-error" role="alert">{error}</p>}
              <Button className="primary-button" type="submit" label="Sign in" variant="primary"
                size="lg" width="100%" isLoading={busy} endContent={<ArrowRight size={17} />} />
            </VStack>
          </form>
          <div className="login-demo">
            <Button label="Explore demo" variant="secondary" onClick={() => onLogin(demoSession)} isDisabled={busy} />
            <span>Uses sample visitor data.</span>
          </div>
        </div>
        <div className="login-cover" aria-hidden="true">
          <div className="pulse pulse-outer"></div>
          <div className="pulse pulse-middle"></div>
          <div className="pulse pulse-inner"></div>
          <div className="pulse-core"><Activity size={62} strokeWidth={1.3} /></div>
          <i className="pulse-point point-one"></i>
          <i className="pulse-point point-two"></i>
          <i className="pulse-point point-three"></i>
          <i className="pulse-point point-four"></i>
        </div>
      </Grid>
    </Card>
  </main>;
}
