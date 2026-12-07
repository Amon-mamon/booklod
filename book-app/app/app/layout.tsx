import { AppShell } from "../../features/app/AppShell";
import { pageMetadata, SITE_DESCRIPTION } from "../../lib/site";

// Private pages. A link to one still previews as Booklod, never with anyone's data.
export const metadata = {
  ...pageMetadata({ title: "Booklod", description: SITE_DESCRIPTION, path: "/", index: false }),
  alternates: undefined,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
