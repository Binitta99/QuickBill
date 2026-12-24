import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Login from './screens/Login'
import NewBill from './screens/NewBill'
import BillView from './screens/BillView'
import Items from './screens/Items'
import Customers from './screens/Customers'
import Ledger from './screens/Ledger'
import Summary from './screens/Summary'
import Settings from './screens/Settings'
import Staff from './screens/Staff'
import ResetPassword from './screens/ResetPassword'
import { useAutoSync } from './useAutoSync'
import './App.css'

const OwnerOnly = ({ children }: { children: React.ReactNode }) =>
  localStorage.getItem('role') === 'owner'
    ? <>{children}</>
    : <Navigate to="/bill/new" replace />

export default function App() {
  useAutoSync()

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<Layout />}>
          <Route path="/bill/new"  element={<NewBill />} />
          <Route path="/bill/:id"  element={<BillView />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/ledger"    element={<Ledger />} />
          <Route path="/summary"   element={<Summary />} />
          <Route path="/items"     element={<OwnerOnly><Items /></OwnerOnly>} />
          <Route path="/settings"  element={<OwnerOnly><Settings /></OwnerOnly>} />
          <Route path="/staff"     element={<OwnerOnly><Staff /></OwnerOnly>} />
          <Route path="*"          element={<Navigate to="/bill/new" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
