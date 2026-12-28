type MessageBarProps = {
  children: string;
};

export function MessageBar({ children }: MessageBarProps) {
  return (
    <p className="message-bar" role="status">
      {children}
    </p>
  );
}
