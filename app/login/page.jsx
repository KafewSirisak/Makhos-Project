"use client"

import Link from "next/link"

export default function LoginPage(){

function handleLogin(e){
e.preventDefault()
alert("Login success")
}

return(

<div className="checker-bg">

<div className="login-card">

<h2>Checkers Login</h2>

<form onSubmit={handleLogin}>

<input
className="input"
type="text"
placeholder="Username"
/>

<input
className="input"
type="password"
placeholder="Password"
/>

<button className="button">
Login
</button>

</form>

<br/>

<Link href="/register">
Create Account
</Link>

<br/>

<Link href="/forgot-password">
Forgot Password
</Link>

</div>

</div>

)

}
