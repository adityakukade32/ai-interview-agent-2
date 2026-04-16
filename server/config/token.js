import jwt from "jsonwebtoken"

const genToken = async (userId, user = null) => {
    try {
        const payload = { userId }
        if (user) {
            payload.user = user
        }
        const token = jwt.sign(payload , process.env.JWT_SECRET , {expiresIn:"7d"})
return token
    } catch (error) {
        console.log(error)
    }

}

export default genToken