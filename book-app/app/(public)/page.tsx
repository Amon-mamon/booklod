import { HomePage } from "../../features/marketing/pages/HomePage";
import { pageMetadata, SITE_DESCRIPTION } from "../../lib/site";

export const metadata = pageMetadata({
  title: "Booklod: Track your books and reading",
  description: SITE_DESCRIPTION,
  path: "/",
});

export default HomePage;
