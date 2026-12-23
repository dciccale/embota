import { BooksLoading } from "@/components/books-loading";
import { LastLibrary } from "@/components/library";

export default function Home() {
  return <LastLibrary fallback={<BooksLoading />} />;
}
