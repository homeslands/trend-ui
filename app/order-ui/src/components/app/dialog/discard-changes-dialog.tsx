import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui'

interface IDiscardChangesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  /** Nút ở lại tiếp tục làm (đóng hộp hỏi, giữ nguyên dialog chính) */
  continueLabel: string
  /** Nút đỏ: bỏ hết và đóng dialog chính */
  discardLabel: string
  onDiscard: () => void
}

// Hộp hỏi khi đóng dialog đang nhập dở — dùng chung cho tạo món, tạo thực đơn,
// sửa món, tải ảnh món để mọi nơi hỏi giống nhau.
export default function DiscardChangesDialog({
  open,
  onOpenChange,
  title,
  description,
  continueLabel,
  discardLabel,
  onDiscard,
}: IDiscardChangesDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {/* Điện thoại: nút tiếp tục nằm trên, nút đỏ nằm dưới để khó bấm nhầm */}
        <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:gap-0">
          <AlertDialogCancel>{continueLabel}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onDiscard}
          >
            {discardLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
