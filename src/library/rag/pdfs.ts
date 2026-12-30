// The source PDFs the "See how it works" page shows, keyed by the same ids
// as the search index (RAG_code/sources.ts). Vite serves each file and
// copies it into the build, so the browser's own PDF viewer can open it.
import generationOfAnimals from "../../../old_source_texts/-384_-322,_Aristoteles,_12_On_the_Generation_of_Animals,_EN.pdf?url";
import nicomacheanEthics from "../../../old_source_texts/99036947.pdf?url";
import republic from "../../../old_source_texts/Plato The Republic (Cambridge, Tom Griffith).pdf?url";
import lives from "../../../old_source_texts/The Lives and Opinions of Eminent Philosophers _ Project Gutenberg.pdf?url";

export type SourcePdf = { id: string; label: string; url: string };

export const SOURCE_PDFS: SourcePdf[] = [
  { id: "plato-republic", label: "Plato · Republic", url: republic },
  { id: "aristotle-nicomachean-ethics-book-1", label: "Aristotle · Ethics", url: nicomacheanEthics },
  { id: "aristotle-generation-of-animals", label: "Aristotle · Animals", url: generationOfAnimals },
  { id: "diogenes-laertius-lives", label: "Diogenes · Lives", url: lives },
];
