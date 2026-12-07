import { BlogPage } from "../../../features/marketing/pages/BlogPage";
import { pageMetadata } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Blog | Booklod",
  description: "Reading tips and product updates from Booklod.",
  path: "/blog",
  index: false, // nothing published yet
});

export default BlogPage;
