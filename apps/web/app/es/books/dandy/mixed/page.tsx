import { dandy } from "@/components/books";
import { Story } from "@/components/story";

const book = dandy("es");
export const metadata = { title: `${book.title} · Embota` };

export default function Page() {
  return <Story lang="es" book={book} />;
}
