import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-text px-6 text-center">
      <h1 className="text-3xl font-semibold text-text">404 - Khong tim thay trang</h1>
      <p className="max-w-md text-sm text-muted-text">
        Duong dan ban vua truy cap khong ton tai hoac da bi thay doi.
      </p>
      <Link className="text-sm font-medium text-primary hover:underline" to="/login">
        Quay ve trang dang nhap
      </Link>
    </div>
  );
}
