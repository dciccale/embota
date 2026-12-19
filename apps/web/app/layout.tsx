import "@embota/ui/book.css";
import "./site.css";
export const metadata = {
  title: "Embota · Make your own picture book",
  description:
    "Write, illustrate and edit personalized picture books. Read a sample story or create a book to share.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
