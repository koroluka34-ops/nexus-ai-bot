package com.example.onlinerpg

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST

data class LoginRequest(val name: String)
data class LoginResponse(val id: String)
data class AttackRequest(val attackerId: String, val targetId: String)
data class PlayersResponse(val players: List<Player>)

interface ApiService {
    @POST("/login")
    suspend fun login(@Body request: LoginRequest): LoginResponse

    @GET("/players")
    suspend fun getPlayers(): PlayersResponse

    @POST("/attack")
    suspend fun attack(@Body request: AttackRequest): Unit
}
