import { useEffect, useState } from "react";
import { User as UserIcon } from "lucide-react";

type Props = {
  src?: string | null;
  name?: string | null;
  sizeClassName?: string;
  textClassName?: string;
  className?: string;
};

export default function UserAvatar({
  src,
  name,
  sizeClassName = "w-10 h-10",
  textClassName = "text-sm",
  className = "",
}: Props) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const trimmedSrc = src?.trim();
  const initial = name?.trim()?.charAt(0)?.toUpperCase() ?? "";

  if (trimmedSrc && !imgError) {
    return (
      <img
        src={trimmedSrc}
        alt={name || "Ảnh đại diện"}
        onError={() => setImgError(true)}
        className={`${sizeClassName} rounded-full object-cover flex-none ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name || "Ảnh đại diện"}
      className={`${sizeClassName} rounded-full flex-none flex items-center justify-center bg-primary/15 text-primary border border-border font-semibold select-none ${textClassName} ${className}`}
    >
      {initial || <UserIcon className="w-1/2 h-1/2" />}
    </div>
  );
}
