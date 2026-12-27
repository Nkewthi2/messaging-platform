import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-text px-6 text-center">
      <h1 className="text-3xl font-semibold text-text">404 - Không tìm thấy trang</h1>
      <p className="max-w-md text-sm text-muted-text">
        Đường dẫn bạn vừa truy cập không tồn tại hoặc đã bị thay đổi.
      </p>
      <Link className="text-sm font-medium text-primary hover:underline" to="/login">
        Quay về trang đăng nhập
      </Link>
    </div>
  );
}
