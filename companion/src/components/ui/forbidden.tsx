import { Notice } from './notice';

export function Forbidden({ who }: { who: string }) {
  return (
    <Notice tone="warn" title="Not for your account">
      This page is for {who}. If you need it, ask your Knowledge Hub maintainer.
    </Notice>
  );
}
