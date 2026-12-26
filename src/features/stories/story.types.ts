export interface Story {
  _id: string;
  caption: string;
  username: string;
  userId: string;
  // The author's current avatar, read live by the API.
  avatar?: string;
  image: string;
  imageFileId?: string;
  imageWidth?: number;
  imageHeight?: number;
  tags?: string;
  likes: string[];
  postDate: string;
  commentCount: number;
}

export interface StoryQuery {
  before?: string;
  userId?: string;
}

export interface StoryPage {
  items: Story[];
  nextCursor: string | null;
  total?: number;
}

export interface StoryFormValues {
  caption: string;
  tags?: string;
  image: string;
  imageFileId?: string;
}

// The API takes the author from the session. On edit, the image fields are
// omitted when unchanged so legacy Base64 images are never re-sent.
export interface StoryInput {
  caption: string;
  tags?: string;
  image?: string;
  imageFileId?: string;
}
