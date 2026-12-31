import { useState } from 'react';
import { HelpCircleIcon } from './Icons.jsx';

const PREFIX = 'briefready_tip_dismissed_';

function isDismissed(id) {
  try {
    return localStorage.getItem(`${PREFIX}${id}`) === '1';
  } catch {
    return false;
  }
}

export function OnboardingTip({ id, children }) {
  const [hidden, setHidden] = useState(() => isDismissed(id));

  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(`${PREFIX}${id}`, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div className="onboarding-tip no-print" role="note">
      <HelpCircleIcon size={15} className="onboarding-tip__icon" />
      <span className="onboarding-tip__text">{children}</span>
      <button
        type="button"
        className="btn btn--subtle btn--sm"
        onClick={dismiss}
        aria-label="Dismiss tip"
      >
        Got it
      </button>
    </div>
  );
}
