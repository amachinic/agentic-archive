import "../library.css";
import "../piece.css";
import type { Metadata } from "next";
import ShowPage from "@/components/ShowPage";

/* A page for one piece of work. Everything on it but the pictures is in the
   part of the address after the “#”, which browsers never send: whoever has
   the link has the page, and nothing is stored. */
export const metadata: Metadata = { title: "A page from the archive", robots: { index: false } };
export default function Page() { return <main className="show"><ShowPage /></main>; }
