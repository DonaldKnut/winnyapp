"use client";

type ConnectionNoticeProps = {
  message: string;
  onRetry?: () => void;
  compact?: boolean;
};

export default function ConnectionNotice({ message, onRetry, compact = false }: ConnectionNoticeProps) {
  return (
    <div className={`connection-notice${compact ? " is-compact" : ""}`} role="alert">
      <div className="connection-notice-copy">
        <strong>Connection issue</strong>
        <p>{message}</p>
      </div>
      {onRetry ? (
        <button type="button" className="connection-notice-retry" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
