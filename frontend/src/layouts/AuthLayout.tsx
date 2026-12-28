import type { ReactNode } from "react";
import Header from "../components/Header";
import { useLocale } from "../i18n/useLocale";

type Props = {
  children: ReactNode;
};

export default function AuthLayout({ children }: Props) {
  useLocale();
  return (
    <div className="min-h-screen bg-background text-text">
      <header className="sticky top-0 z-20 bg-background">
        <div className="max-w mx-auto w-full">
          <Header />
        </div>
      </header>

      <div className="flex items-center justify-center py-6 sm:py-12 px-3 sm:px-4">
        <div className="w-full max-w-md p-5 sm:p-8 rounded-2xl bg-surface border border-border shadow-sm">
          {children}
        </div>
      </div>
    </div>
  );
}