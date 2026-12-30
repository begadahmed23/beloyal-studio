"use client";

import { useState, type ReactElement } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "./alert-dialog";

type Message = { title: string; description: string };

export function ConfirmAction({ children, title, description, confirmLabel, cancelLabel, onConfirm }: Message & {
  children: ReactElement; confirmLabel: string; cancelLabel: string; onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return <AlertDialog open={open} onOpenChange={setOpen}>
    <AlertDialogTrigger render={children} />
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11">{cancelLabel}</AlertDialogCancel>
        <AlertDialogAction type="button" className="min-h-11" onClick={() => {
          setOpen(false);
          onConfirm();
        }}>{confirmLabel}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

export function NoticePopup({ title, description, onClose }: Message & { onClose: () => void }) {
  return <AlertDialog open onOpenChange={open => { if (!open) onClose(); }}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel className="min-h-11">OK</AlertDialogCancel></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
