"use client";
import { CircleAlert, Trash2 } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useLanguage } from "@/components/language";

type Question = {
  title: string;
  description: ReactNode;
  accept: string;
  cancel?: string;
  tone?: "delete" | "danger";
};
type Ask = (question: Question) => Promise<boolean>;
const Confirmation = createContext<Ask | null>(null);

export function useConfirmation() {
  const ask = useContext(Confirmation);
  if (!ask) throw Error("Confirmation requires a Studio.");
  return ask;
}

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const resolve = useRef<((accepted: boolean) => void) | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const ask = useCallback<Ask>((next) => {
    if (resolve.current) return Promise.resolve(false);
    return new Promise<boolean>((done) => {
      resolve.current = done;
      setQuestion(next);
    });
  }, []);
  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);
  useEffect(() => () => resolve.current?.(false), []);
  function answer(accepted: boolean) {
    dialog.current?.close();
    resolve.current?.(accepted);
    resolve.current = null;
    setQuestion(null);
  }
  const Icon = question?.tone === "delete" ? Trash2 : CircleAlert;
  return (
    <Confirmation.Provider value={ask}>
      {children}
      {question && (
        <dialog
          ref={dialog}
          className="confirmation"
          aria-labelledby={id}
          aria-describedby={id + "-description"}
          onCancel={(event) => {
            event.preventDefault();
            answer(false);
          }}
        >
          <div className="confirmation-icon" data-danger={!!question.tone}>
            <Icon size={24} aria-hidden="true" />
          </div>
          <h2 id={id}>{question.title}</h2>
          <div id={id + "-description"}>{question.description}</div>
          <div className="row">
            <button type="button" onClick={() => answer(false)}>
              {question.cancel ?? t("Cancel")}
            </button>
            <button
              type="button"
              className={question.tone ? "destructive" : "primary"}
              onClick={() => answer(true)}
            >
              {question.accept}
            </button>
          </div>
        </dialog>
      )}
    </Confirmation.Provider>
  );
}
