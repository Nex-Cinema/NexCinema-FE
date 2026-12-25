import { Link } from 'react-router-dom';
import nexCinemaLogo from '../../assets/nexcinema-logo.png';

const Brand = ({ compact = false }) => (
  <Link to="/" className="nex-brand inline-flex shrink-0 items-center" aria-label="NexCinema - Trang chủ">
    <img
      src={nexCinemaLogo}
      alt="NexCinema"
      className={`${compact ? 'h-9' : 'h-11'} w-auto object-contain`}
    />
  </Link>
);

export default Brand;
