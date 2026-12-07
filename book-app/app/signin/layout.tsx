import { pageMetadata } from "../../lib/site";

export const metadata = pageMetadata({
  title: "Sign in | Booklod",
  description: "Sign in to Booklod or create a free account to start tracking your books.",
  path: "/signin",
  index: false,
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
