import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { books } from "@/components/books";
import { Story } from "@/components/story";

type Props = PageProps<"/es/books/[slug]">;

export const dynamicParams = false;
export function generateStaticParams() {
  return books.map(({ slug }) => ({ slug }));
}

async function find({ params }: Props) {
  const { slug } = await params;
  return books.find((book) => book.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, idea, blurb } = await find(props);
  return { title: `${title} · Embota`, description: blurb ?? idea };
}

export default async function Page(props: Props) {
  return <Story lang="es" book={await find(props)} />;
}
