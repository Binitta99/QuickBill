import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Login from './screens/Login'
import NewBill from './screens/NewBill'
import BillView from './screens/BillView'
import Items from './screens/Items'
import Customers from './screens/Customers'
import Ledger from './screens/Ledger'
import './App.css'

const Placeholder = ({ title }: { title: string }) => <h2>{title}</h2>

const OwnerItems = () =>
  localStorage.getItem('role') === 'owner' ? <Items /> : <Navigate to="/bill/new" replace />

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Layout />}>
          <Route path="/bill/new" element={<NewBill />} />
          <Route path="/bill/:id" element={<BillView />} />
          <Route path="/items" element={<OwnerItems />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/ledger" element={<Ledger />} />
          <Route path="/summary" element={<Placeholder title="Summary" />} />
          <Route path="*" element={<Navigate to="/bill/new" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}