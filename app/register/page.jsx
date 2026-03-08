"use client"

export default function Register(){

function handleRegister(e){
e.preventDefault()
alert("Register Complete")
}

return(

<div className="checker-bg">

<div className="login-card">

<h2>Create Account</h2>

<form onSubmit={handleRegister}>

<input
className="input"
placeholder="Username"
/>

<input
className="input"
placeholder="Email"
/>

<input
className="input"
type="password"
placeholder="Password"
/>

<button className="button">
Register
</button>

</form>

</div>

</div>

)

}
