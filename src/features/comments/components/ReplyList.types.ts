import type { Comment } from "../comment.types";
import type { ReplyTarget } from "./Comment.types";

export interface ReplyListProps {
  comments: readonly Comment[];
  targetComment?: string;
  rootComment: Comment;
  setReplyTarget: (target: ReplyTarget) => void;
}
