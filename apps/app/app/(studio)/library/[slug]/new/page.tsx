"use client";
import { LibraryPage } from "@/components/library";
import { BriefLoading, NewBook } from "@/components/new-book";

export default function Page() {
  return (
    <LibraryPage fallback={<BriefLoading />}>
      {(library) => <NewBook library={library} />}
    </LibraryPage>
  );
}
