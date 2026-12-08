import { createContext, useCallback, useContext, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import Modal from "./Modal";

// Toast notices and confirmation dialogs, replacing window.alert/confirm and
// emoji status messages.
//
//   const { toast, confirm } = useFeedback();
//   toast.success("Account created");
//   if (await confirm({ title: "Remove account?", danger: true })) { ... }

const FeedbackContext = createContext(null);

const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info };

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (type, message, { duration } = {}) => {
      const id = ++idRef.current;
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
      const ms = duration ?? (type === "error" ? 7000 : 4000);
      if (ms > 0) setTimeout(() => dismiss(id), ms);
      return id;
    },
    [dismiss]
  );

  const toastRef = useRef(null);
  if (!toastRef.current) {
    toastRef.current = {};
  }
  toastRef.current.success = (msg, opts) => show("success", msg, opts);
  toastRef.current.error = (msg, opts) => show("error", msg, opts);
  toastRef.current.info = (msg, opts) => show("info", msg, opts);

  const confirm = useCallback(
    ({ title = "Are you sure?", message = "", confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false } = {}) =>
      new Promise((resolve) => {
        setDialog({ title, message, confirmLabel, cancelLabel, danger, resolve });
      }),
    []
  );

  const closeDialog = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast: toastRef.current, confirm }}>
      {children}

      {createPortal(
        <div className="tp-toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => {
            const Icon = ICONS[t.type] || Info;
            return (
              <div key={t.id} className={`tp-toast ${t.type}`}>
                <Icon size={18} className="tp-toast-icon" />
                <div>{t.message}</div>
                <button type="button" className="tp-toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>,
        document.body
      )}

      <Modal
        open={!!dialog}
        onClose={() => closeDialog(false)}
        title={dialog?.title}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => closeDialog(false)}>
              {dialog?.cancelLabel}
            </button>
            <button
              type="button"
              className={dialog?.danger ? "btn-danger" : "btn-primary"}
              onClick={() => closeDialog(true)}
            >
              {dialog?.confirmLabel}
            </button>
          </>
        }
      >
        <div style={{ fontSize: 13.5, color: "var(--tp-text-2)", lineHeight: 1.55 }}>{dialog?.message}</div>
      </Modal>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback must be used inside <FeedbackProvider>");
  return ctx;
}

// Inline message for forms (success / error / info), with an icon.
export function InlineAlert({ type = "info", children, style }) {
  const Icon = ICONS[type] || Info;
  return (
    <div className={`tp-alert ${type}`} role={type === "error" ? "alert" : "status"} style={style}>
      <Icon size={16} />
      <div>{children}</div>
    </div>
  );
}
