import { CameraOutlined, MinusOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Modal, message } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";

import { normalizeApiError } from "../../../api/errors";
import { useAppDispatch } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import { userUpdated } from "../../auth/authSlice";
import { removeAvatarRequest, uploadAvatar } from "../avatarApi";
import { cropAvatar, loadImage, validateAvatarSource } from "../cropImage";
import styles from "./AvatarEditor.module.css";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface AvatarEditorProps {
  username: string;
  avatar?: string;
  size: number;
}

const errorMessage = (error: unknown) => normalizeApiError(error).message;

// The signed-in user's own avatar: a button that opens the photo picker and
// a crop dialog. The photo is cropped and shrunk in the browser before upload.
const AvatarEditor = ({ username, avatar, size }: AvatarEditorProps) => {
  const dispatch = useAppDispatch();
  const input = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Free the picked file's memory when the dialog closes or another is picked.
  useEffect(() => () => {
    if (source) URL.revokeObjectURL(source);
  }, [source]);

  const closeCropper = () => {
    if (saving) return;
    setSource(null);
    setError(null);
  };

  const choosePhoto = () => {
    setMenuOpen(false);
    input.current?.click();
  };

  const onFile = (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    try {
      validateAvatarSource(file);
    } catch (problem) {
      void message.error(errorMessage(problem));
      return;
    }
    setCrop({ x: 0, y: 0 });
    setZoom(MIN_ZOOM);
    setArea(null);
    setError(null);
    setSource(URL.createObjectURL(file));
  };

  const onCropComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), []);

  const save = async () => {
    if (!source || !area) return;
    setSaving(true);
    setError(null);
    try {
      const image = await loadImage(source);
      const user = await uploadAvatar(await cropAvatar(image, area));
      dispatch(userUpdated(user));
      setSource(null);
      void message.success("Profile photo updated.");
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    try {
      dispatch(userUpdated(await removeAvatarRequest()));
      setMenuOpen(false);
      void message.success("Profile photo removed.");
    } catch (problem) {
      void message.error(errorMessage(problem));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => (avatar ? setMenuOpen(true) : choosePhoto())}
        aria-label={avatar ? "Change profile photo" : "Add profile photo"}
      >
        <UserAvatar username={username} src={avatar} size={size} ring />
        <span className={styles.badge} aria-hidden="true">
          <CameraOutlined />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className={styles.input}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => onFile(event.target.files?.[0])}
      />

      <Modal
        open={menuOpen}
        onCancel={() => !removing && setMenuOpen(false)}
        footer={null}
        title="Change profile photo"
        width={360}
        centered
        className={styles.menu}
      >
        <div className={styles.menuActions}>
          <Button block size="large" type="primary" onClick={choosePhoto}>
            Upload photo
          </Button>
          <Button block size="large" danger loading={removing} onClick={() => void remove()}>
            Remove current photo
          </Button>
          <Button block size="large" type="text" disabled={removing} onClick={() => setMenuOpen(false)}>
            Cancel
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(source)}
        onCancel={closeCropper}
        title="Crop profile photo"
        width={440}
        centered
        destroyOnClose
        maskClosable={!saving}
        closable={!saving}
        footer={[
          <Button key="cancel" disabled={saving} onClick={closeCropper}>
            Cancel
          </Button>,
          <Button key="save" type="primary" loading={saving} disabled={!area} onClick={() => void save()}>
            Save
          </Button>,
        ]}
      >
        <div className={styles.cropArea}>
          {source ? (
            <Cropper
              image={source}
              crop={crop}
              zoom={zoom}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              aspect={1}
              cropShape="round"
              // Fill the square so the circle is as large as the dialog allows.
              objectFit="cover"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              onMediaLoaded={() => setError(null)}
            />
          ) : null}
        </div>
        <div className={styles.zoom}>
          <MinusOutlined aria-hidden="true" />
          <input
            type="range"
            className={styles.slider}
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            aria-label="Zoom"
            disabled={saving}
          />
          <PlusOutlined aria-hidden="true" />
        </div>
        <p className={styles.hint}>Drag to reposition. Pinch, scroll or use the slider to zoom.</p>
        {error ? <Alert type="error" showIcon message={error} /> : null}
      </Modal>
    </>
  );
};

export default AvatarEditor;
