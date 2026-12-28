"use client";
import { type Library, LibraryPage } from "@/components/library";
import { BriefLoading, NewBook } from "@/components/new-book";
import { ScienceOrder } from "@/components/science/science-order";
import { useWorld } from "@/components/world";

function Order({ library }: { library: Library }) {
  const { world } = useWorld();
  return world === "science" ? (
    <ScienceOrder library={library} />
  ) : (
    <NewBook library={library} />
  );
}
export default function Page() {
  return (
    <LibraryPage fallback={<BriefLoading />}>
      {(library) => <Order library={library} />}
    </LibraryPage>
  );
}
