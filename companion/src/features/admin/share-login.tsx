import { CopyButton } from '@/components/ui/copy-button';

/** The sign-in details to give a new employee (same as vorldx-hub's "share with employee" box). */
export function ShareLogin({
  portal,
  username,
  password,
}: {
  portal: string;
  username: string;
  password: string;
}) {
  const text = `Portal: ${portal}\nUsername: ${username}\nPassword: ${password} (you choose your own at first sign-in)`;
  return (
    <div className="rounded-xl border border-line bg-strong p-3">
      <p className="text-sm font-semibold">Share with the employee</p>
      <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-sm">{text}</pre>
      <div className="mt-2">
        <CopyButton text={text} label="Copy sign-in details" className="vx-btn vx-btn-sm" />
      </div>
    </div>
  );
}
