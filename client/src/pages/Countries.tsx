import { Link, useNavigate } from 'react-router';
import { REGIONS, type CountryCard } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import AfricaMap from '../components/AfricaMap.tsx';
import { Load } from '../components/common.tsx';
import { REGION_CLASS } from '../format.ts';

export default function Countries() {
  const countries = useApi<CountryCard[]>('/countries');
  const navigate = useNavigate();
  return (
    <>
      <title>Countries | Maktaba</title>
      <h1>Countries</h1>
      <p className="lead">All 54 African members of the United Nations, in the five regions the African Union uses.</p>
      <Load from={countries}>
        {(list) => (
          <>
          <div className="filters">
            <label>Go to a country
              <select defaultValue="" onChange={(e) => navigate(`/countries/${e.target.value}`)}>
                <option value="" disabled>Choose one</option>
                {list.map((c) => <option key={c.iso} value={c.slug}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <div className="countries">
            <div className="map-box">
              <AfricaMap countries={list} links />
              <p className="small">Western Sahara is grey because its status is disputed. <Link to="/about#western-sahara">Why it has no page</Link></p>
            </div>
            <div>
              {REGIONS.map((region) => (
                <section key={region} className={`region ${REGION_CLASS[region]}`}>
                  <h2>{region}</h2>
                  <ul>
                    {list.filter((c) => c.region === region).map((c) => <li key={c.iso}><Link to={`/countries/${c.slug}`}>{c.name}</Link></li>)}
                  </ul>
                </section>
              ))}
            </div>
          </div>
          </>
        )}
      </Load>
    </>
  );
}
