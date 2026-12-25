import { maxSearchLength } from "@rice-anime/shared";
import type { FormEvent } from "react";
import styles from "./SearchForm.module.css";
import { Button } from "./ui/Button.tsx";
import { Input } from "./ui/Input.tsx";

interface SearchFormProps {
  text: string;
  onChange: (text: string) => void;
  onSearch: (text: string) => void;
}

/** El buscador de la cabecera. Solo busca al enviarlo, para visitar jkanime lo mínimo. */
export function SearchForm({ text, onChange, onSearch }: SearchFormProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onSearch(text.trim());
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <Input
        variant="field"
        type="search"
        aria-label="Buscar un Anime en jkanime"
        placeholder="Buscar un Anime en jkanime"
        maxLength={maxSearchLength}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
      <Button variant="secondary" type="submit">
        Buscar
      </Button>
    </form>
  );
}
