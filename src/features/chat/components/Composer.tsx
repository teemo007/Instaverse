import { SendOutlined } from "@ant-design/icons";
import { Button, Input } from "antd";
import { useRef, useState, type KeyboardEvent } from "react";

import { MAX_MESSAGE_LENGTH, messageLength } from "../chatSlice";
import styles from "./Messages.module.css";

// The counter appears once a message gets close to the limit.
export const COUNTER_FROM = 1800;

interface ComposerProps {
  disabled?: boolean;
  placeholder?: string;
  onSend: (text: string) => void;
}

const Composer = ({ disabled = false, placeholder = "Message…", onSend }: ComposerProps) => {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const length = messageLength(text);
  const tooLong = length > MAX_MESSAGE_LENGTH;
  const canSend = !disabled && !tooLong && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while an input method is composing picks a candidate instead.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (event.keyCode === 229) return;
    event.preventDefault();
    submit();
  };

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className={styles.composerField}>
        <Input.TextArea
          ref={(instance) => {
            inputRef.current = instance?.resizableTextArea?.textArea ?? null;
          }}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Message"
          autoSize={{ minRows: 1, maxRows: 5 }}
          variant="borderless"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {length > COUNTER_FROM ? (
          <span
            className={tooLong ? styles.counterOver : styles.counter}
            aria-live="polite"
          >
            {length}/{MAX_MESSAGE_LENGTH}
          </span>
        ) : null}
      </div>
      <Button
        type="primary"
        shape="circle"
        htmlType="submit"
        icon={<SendOutlined />}
        disabled={!canSend}
        aria-label="Send"
      />
    </form>
  );
};

export default Composer;
