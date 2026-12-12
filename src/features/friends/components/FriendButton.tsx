import {
  CheckOutlined,
  DownOutlined,
  EllipsisOutlined,
  MessageOutlined,
  StopOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { Button, Dropdown, Modal, Space, message, type MenuProps } from "antd";
import { useState, type ReactNode } from "react";

import type { AppError } from "../../../api/api.types";
import { useAppDispatch } from "../../../app/hooks";
import { useOpenConversation } from "../../chat/useChatSync";
import { performFriendAction } from "../friendsSlice";
import type { FriendAction, Relationship } from "../friends.types";

interface FriendButtonProps {
  userId: string;
  username: string;
  relationship: Relationship;
  size?: "small" | "middle";
  // Profile pages offer blocking from an extra "more" menu.
  showMore?: boolean;
  onChanged?: () => void;
}

const errorMessage = (error: AppError, username: string): string => {
  switch (error.status) {
    case 403:
      return `You can't send ${username} a friend request.`;
    case 404:
      return `${username} no longer exists.`;
    case 409:
      return "This request changed. Showing the latest status.";
    case 429:
      return "Too many requests. Try again in a minute.";
    default:
      return error.message;
  }
};

const FriendButton = ({
  userId,
  username,
  relationship,
  size = "middle",
  showMore = false,
  onChanged,
}: FriendButtonProps) => {
  const dispatch = useAppDispatch();
  const [modal, modalContext] = Modal.useModal();
  const [busy, setBusy] = useState<FriendAction | null>(null);
  const { open: openConversation, openingId } = useOpenConversation();

  const run = async (action: FriendAction): Promise<void> => {
    setBusy(action);
    try {
      const result = await dispatch(performFriendAction({ action, peerId: userId })).unwrap();
      if (action === "request") {
        void (result === "incoming"
          ? message.info(`${username} already sent you a request. Accept it to become friends.`)
          : message.success(`Friend request sent to ${username}.`));
      } else if (action === "accept") {
        void message.success(`You and ${username} are now friends.`);
      } else if (action === "block") {
        void message.success(`${username} is blocked.`);
      }
    } catch (error) {
      void message.error(errorMessage(error as AppError, username));
    } finally {
      setBusy(null);
      onChanged?.();
    }
  };

  const confirm = (action: FriendAction, title: string, content: string, okText: string) => {
    void modal.confirm({
      title,
      content,
      okText,
      okButtonProps: { danger: action !== "cancel" },
      cancelText: "Keep",
      onOk: () => run(action),
    });
  };

  const confirmRemove = () =>
    confirm(
      "remove",
      `Remove ${username} from your friends?`,
      "Your conversation will be hidden until you are friends again.",
      "Remove",
    );
  const confirmBlock = () =>
    confirm(
      "block",
      `Block ${username}?`,
      "They won't be able to send you friend requests or messages. They aren't notified.",
      "Block",
    );

  if (relationship === "self") return null;

  let primary: ReactNode;
  switch (relationship) {
    case "none":
      primary = (
        <Button
          type="primary"
          size={size}
          icon={<UserAddOutlined />}
          loading={busy === "request"}
          onClick={() => void run("request")}
        >
          Add friend
        </Button>
      );
      break;
    case "outgoing":
      primary = (
        <Button
          size={size}
          loading={busy === "cancel"}
          onClick={() =>
            confirm(
              "cancel",
              `Cancel your request to ${username}?`,
              "You can send a new request later.",
              "Cancel request",
            )
          }
        >
          Requested
        </Button>
      );
      break;
    case "incoming":
      primary = (
        <>
          <Button
            type="primary"
            size={size}
            loading={busy === "accept"}
            disabled={busy === "decline"}
            onClick={() => void run("accept")}
          >
            Accept
          </Button>
          <Button
            size={size}
            loading={busy === "decline"}
            disabled={busy === "accept"}
            onClick={() => void run("decline")}
          >
            Decline
          </Button>
        </>
      );
      break;
    case "friends": {
      const items: MenuProps["items"] = [
        { key: "remove", label: "Remove friend", danger: true, onClick: confirmRemove },
      ];
      primary = (
        <>
          <Button
            type="primary"
            size={size}
            icon={<MessageOutlined />}
            loading={openingId === userId}
            onClick={() => void openConversation(userId, username)}
          >
            Message
          </Button>
          <Dropdown trigger={["click"]} menu={{ items }}>
            <Button size={size} icon={<CheckOutlined />} loading={busy === "remove"}>
              <Space size={4}>
                Friends
                <DownOutlined />
              </Space>
            </Button>
          </Dropdown>
        </>
      );
      break;
    }
    case "blocked":
      primary = (
        <Button
          size={size}
          icon={<StopOutlined />}
          loading={busy === "unblock"}
          onClick={() => void run("unblock")}
        >
          Unblock
        </Button>
      );
      break;
  }

  const moreItems: MenuProps["items"] =
    showMore && relationship !== "blocked"
      ? [{ key: "block", label: `Block ${username}`, danger: true, onClick: confirmBlock }]
      : [];

  return (
    <Space size={8} wrap>
      {modalContext}
      {primary}
      {moreItems.length ? (
        <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: moreItems }}>
          <Button
            size={size}
            icon={<EllipsisOutlined />}
            loading={busy === "block"}
            aria-label={`More actions for ${username}`}
          />
        </Dropdown>
      ) : null}
    </Space>
  );
};

export default FriendButton;
