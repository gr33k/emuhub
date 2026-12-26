import PlatformIcon from '@/components/PlatformIcon';

interface SystemSelectLabelProps {
  systemId: string;
  label: string;
  iconClassName?: string;
  textClassName?: string;
}

export default function SystemSelectLabel({
  systemId,
  label,
  iconClassName = 'w-8 h-8',
  textClassName = 'truncate',
}: SystemSelectLabelProps) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <PlatformIcon systemId={systemId} className={iconClassName} />
      <span className={textClassName}>{label}</span>
    </div>
  );
}
