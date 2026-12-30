// Finds whichever PDFs exist at build time, so missing ones don't break the build.
const files = import.meta.glob<string>([
  "../../../old_source_texts/*.pdf",
  // Copyrighted translations the search no longer uses, if still on this computer.
  "!../../../old_source_texts/99036947.pdf",
  "!../../../old_source_texts/Plato The Republic*.pdf",
], {
  eager: true,
  query: "?url",
  import: "default",
});

const pdf = (name: string): string | undefined =>
  files[`../../../old_source_texts/${name}`];

export type SourcePdf = { id: string; label: string; url: string };

const ALL_PDFS: { id: string; label: string; url: string | undefined }[] = [
  { id: "plato-republic", label: "Plato · Republic", url: pdf("republic-jowett.pdf") },
  { id: "aristotle-nicomachean-ethics-book-1", label: "Aristotle · Ethics", url: pdf("nicomachean-ethics-chase.pdf") },
  { id: "aristotle-generation-of-animals", label: "Aristotle · Animals", url: pdf("-384_-322,_Aristoteles,_12_On_the_Generation_of_Animals,_EN.pdf") },
  { id: "diogenes-laertius-lives", label: "Diogenes · Lives", url: pdf("The Lives and Opinions of Eminent Philosophers _ Project Gutenberg.pdf") },
];

export const SOURCE_PDFS: SourcePdf[] = ALL_PDFS.filter(
  (p): p is SourcePdf => p.url !== undefined
);
