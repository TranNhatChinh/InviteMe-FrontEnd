"use client";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Button } from "@/shared/ui/button";
export type GuestRuleNotice = {
  title: string;
  description: string;
  actionLabel?: string;
  action?: () => void;
};
export function GuestRuleDialog({
  notice,
  onClose,
}: {
  notice: GuestRuleNotice | null;
  onClose: () => void;
}) {
  return (
    <AlertDialog.Root
      open={notice !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[70] bg-black/40" />
        <AlertDialog.Content className="fixed left-1/2 top-1/2 z-[71] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-card p-6 shadow-xl">
          <AlertDialog.Title className="text-lg font-semibold">{notice?.title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {notice?.description}
          </AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="outline">{notice?.action ? "Để sau" : "Đã hiểu"}</Button>
            </AlertDialog.Cancel>
            {notice?.action && (
              <Button
                onClick={() => {
                  const action = notice.action;
                  onClose();
                  action?.();
                }}
              >
                {notice.actionLabel}
              </Button>
            )}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
