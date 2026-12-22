import { Link } from 'react-router';

export default function About() {
  return (
    <article className="reading prose">
      <title>About and sources | Maktaba</title>
      <h1>About this library</h1>
      <p>Maktaba puts African history, books and community knowledge in one place that's free to read. Every country has its own page, and the library grows when people who know more add to it.</p>

      <h2 id="sources">Where the facts come from</h2>
      <p>Each page lists its sources at the bottom. Country pages use the CIA World Factbook, BBC country profiles, the encyclopedia Countries and Their Cultures, and news reports for recent years. Biographies, kingdoms and history come from Britannica, South African History Online, BlackPast, World History Encyclopedia, museums, universities and the Nobel Prize. Community knowledge pages use UNESCO and FAO records. We wrote the text in our own words, so open the source before you quote anything in school or at work. The map outlines come from Natural Earth.</p>
      <p>Found a mistake? Every page has a report form at the bottom, and you don't need an account to use it.</p>

      <h2 id="books">Books and copyright</h2>
      <p>The <Link to="/books">book catalogue</Link> comes from <a href="https://openlibrary.org">Open Library</a>, a free project of the Internet Archive that lists books from libraries around the world. We took every record it files under Africa or one of the 54 countries. Library records have mistakes now and then, so a title can carry the wrong year or turn up under the wrong country. Every book has a page here. When a book is free of copyright, you can read its text on Maktaba, with pictures of the printed pages beside it. A computer at the Internet Archive read the words from the scans, so a few are wrong. We can't show the pages of a book that's still in copyright.</p>
      <p>We only put a full book on this site when it's out of copyright or its licence allows it. For the rest we link to a legal copy, or tell you to ask a library or bookshop. Some old books about Africa were written by colonial officers and missionaries, and their language can be racist. We keep a few because they hold records you can't get elsewhere, and each one starts with a note.</p>

      <h2 id="community-knowledge">Community knowledge</h2>
      <p>Knowledge belongs to the people who made it. Each page names the community and, where we know, the people who keep it alive. Contributors must confirm that the community agreed to share it. We don't publish sacred, secret or restricted knowledge, and medicine pages describe history. They aren't health advice.</p>
      <p>If you speak for a community and want something changed or taken down, use the report form on that page. An editor can hide it while you talk.</p>

      <h2 id="western-sahara">Which countries are here</h2>
      <p>We list the 54 African countries that are members of the United Nations and group them the way the African Union does. The African Union also counts the Sahrawi Arab Democratic Republic as a member. Morocco controls most of that territory, Western Sahara, and the United Nations lists it as non-self-governing. We show it in grey on the map because the question isn't settled.</p>

      <h2 id="privacy">Your data</h2>
      <p>There are no ads and no trackers, and you only need an account to save or add things. The <Link to="/privacy">privacy page</Link> says exactly what we store and how to delete it.</p>
    </article>
  );
}
