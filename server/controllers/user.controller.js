import User from "../models/user.model.js"


export const getCurrentUser = async (req,res) => {
    try {
        const userId = req.userId
        const user = await User.findById(userId)
        if(!user) {
            if (req.authUser) {
                return res.status(200).json(req.authUser)
            }
            return res.status(404).json({message:"user does not found"})
        }
        return res.status(200).json(user)
    } catch (error) {
        if (req.authUser) {
            return res.status(200).json(req.authUser)
        }
         return res.status(500).json({message:`failed to get currentUser ${error}`})
    }
}