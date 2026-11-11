/** Compatibility names for screens written before v2: both render the v2 components (components/ui.tsx). */
import { Button, StateMessage } from '@/components/ui';

export function EmptyState({ title, message, actionLabel, onAction }: { title: string; message?: string; actionLabel?: string; onAction?: () => void }) {
  return <StateMessage title={title} body={message} action={actionLabel} onAction={onAction} />;
}

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Button label={label} onPress={onPress} disabled={disabled} />;
}
