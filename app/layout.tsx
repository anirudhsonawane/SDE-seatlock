import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'Seatlock — Live events, locked in.',description:'Concurrency-safe ticket booking demo'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
